import CommonCrypto
import Foundation
import AdventureCore

/// Password storage and session-token signing.
///
/// PBKDF2-HMAC-SHA256 with a per-install salt, stored in `config.json`; the
/// password itself is never written anywhere. `CommonCrypto` comes from the SDK,
/// so this needs no dependency of its own.
public enum PasswordHash {

    /// OWASP's current floor for PBKDF2-HMAC-SHA256. It costs roughly 100 ms on
    /// an M1, which is why a successful Basic auth is immediately traded for a
    /// signed cookie rather than repeated on every request.
    public static let iterations: UInt32 = 210_000

    public static func makeSalt() -> String {
        var bytes = [UInt8](repeating: 0, count: 16)
        _ = SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes)
        return Data(bytes).base64EncodedString()
    }

    public static func derive(password: String, salt: String) -> String {
        let passwordBytes = Array(password.utf8).map { Int8(bitPattern: $0) }
        let saltBytes = Array(Data(base64Encoded: salt) ?? Data(salt.utf8))
        var derived = [UInt8](repeating: 0, count: 32)

        let status = CCKeyDerivationPBKDF(
            CCPBKDFAlgorithm(kCCPBKDF2),
            passwordBytes, passwordBytes.count,
            saltBytes, saltBytes.count,
            CCPseudoRandomAlgorithm(kCCPRFHmacAlgSHA256),
            iterations,
            &derived, derived.count
        )

        guard status == kCCSuccess else { return "" }
        return Data(derived).base64EncodedString()
    }

    /// Produces the pair to store in `config.json`.
    public static func make(password: String) -> (hash: String, salt: String) {
        let salt = makeSalt()
        return (derive(password: password, salt: salt), salt)
    }

    public static func verify(password: String, hash: String, salt: String) -> Bool {
        guard !hash.isEmpty, !salt.isEmpty else { return false }
        return constantTimeEquals(derive(password: password, salt: salt), hash)
    }

    /// Compares in time proportional to the length, never to the number of
    /// matching bytes. A short-circuiting `==` leaks how much of a guess was
    /// right, one byte at a time.
    public static func constantTimeEquals(_ lhs: String, _ rhs: String) -> Bool {
        let left = Array(lhs.utf8)
        let right = Array(rhs.utf8)
        guard left.count == right.count else { return false }

        var difference: UInt8 = 0
        for index in left.indices {
            difference |= left[index] ^ right[index]
        }

        return difference == 0
    }

    static func hmac(_ message: String, key: [UInt8]) -> String {
        var mac = [UInt8](repeating: 0, count: Int(CC_SHA256_DIGEST_LENGTH))
        let messageBytes = Array(message.utf8)

        CCHmac(CCHmacAlgorithm(kCCHmacAlgSHA256), key, key.count, messageBytes, messageBytes.count, &mac)
        return Data(mac).base64EncodedString()
    }
}

/// The signed cookie issued after a successful Basic auth.
///
/// iOS Safari re-prompts for Basic credentials on every reconnect, which is
/// unpleasant on a phone and fatal for an SSE stream that reconnects on its own.
/// The token carries only an expiry — there is one user — and is signed with a
/// key derived from the stored password hash, so **changing the password
/// invalidates every outstanding token** without needing anywhere to record them.
public struct SessionToken: Sendable {
    public static let cookieName = "ia_session"
    public static let lifetime: TimeInterval = 30 * 24 * 60 * 60

    private let key: [UInt8]

    public init(server: Configuration.Server) {
        key = Array((server.passwordHash + server.passwordSalt).utf8)
    }

    public func mint(now: Date = Date()) -> String {
        let expiry = String(Int(now.addingTimeInterval(SessionToken.lifetime).timeIntervalSince1970))
        return "\(expiry).\(PasswordHash.hmac(expiry, key: key))"
    }

    public func isValid(_ token: String, now: Date = Date()) -> Bool {
        let parts = token.split(separator: ".", maxSplits: 1, omittingEmptySubsequences: false)
        guard parts.count == 2, let expiry = TimeInterval(parts[0]) else { return false }

        // Signature first, then expiry: an unsigned token must not be able to
        // tell an attacker anything about the clock.
        guard PasswordHash.constantTimeEquals(String(parts[1]), PasswordHash.hmac(String(parts[0]), key: key)) else {
            return false
        }

        return now.timeIntervalSince1970 < expiry
    }
}
