import Foundation

/// What counts as Japanese, and what to say when a turn is not.
///
/// A turn in MugenMonogatari has to contain Japanese, because producing the
/// language is where the learning happens and a mode that quietly accepts English
/// is a mode that never asks anything of its player. The test is deliberately weak
/// — one Japanese character is enough — for the same reason the tone dial is a
/// number rather than a paragraph: a rule that tries to judge *how much* Japanese
/// is enough is a rule that will one day refuse a sentence somebody worked hard on.
///
/// **This is a server rule and lives only here**, exactly as `Aside.question` does
/// and for the identical reason: whether a line advances the story is mechanical,
/// and this codebase does not let the model make those decisions (`PRD.md` §5). The
/// browser is told what happened; it never works it out.
public enum JapaneseInput {

    /// Whether a line has any Japanese in it at all.
    ///
    /// Hiragana, katakana, or CJK ideographs. Notably **not** romaji: see
    /// `refusal` for why that is a decision rather than an omission.
    ///
    /// Half-width katakana and the CJK extensions are included because a player
    /// pasting from elsewhere gets them without asking, and a refusal that depends
    /// on which keyboard produced a character is a refusal nobody can act on.
    public static func containsJapanese(_ input: String) -> Bool {
        input.unicodeScalars.contains { scalar in
            switch scalar.value {
            case 0x3040...0x309F,   // hiragana
                 0x30A0...0x30FF,   // katakana
                 0x31F0...0x31FF,   // katakana phonetic extensions
                 0xFF66...0xFF9D,   // half-width katakana
                 0x4E00...0x9FFF,   // CJK unified ideographs
                 0x3400...0x4DBF,   // CJK extension A
                 0xF900...0xFAFF:   // CJK compatibility ideographs
                return true
            default:
                return false
            }
        }
    }

    /// Whether this line should be refused rather than played.
    ///
    /// Only a *turn* is held to this. An aside is exempt on purpose: the hatch
    /// exists so a player who cannot yet phrase something can ask how, and a hatch
    /// that must itself be phrased in Japanese is a locked door with the key
    /// behind it.
    public static func refuses(_ input: String) -> Bool {
        let trimmed = input.trimmingCharacters(in: .whitespacesAndNewlines)
        // An empty input is the opening scene, which the player did not write.
        guard !trimmed.isEmpty else { return false }
        guard Aside.addressed(in: trimmed) == nil else { return false }
        return !containsJapanese(trimmed)
    }

    /// What the player is told instead of a scene.
    ///
    /// In the sensei's voice, and carrying the way out in the same breath: a
    /// refusal that only says no leaves a player who cannot phrase their move with
    /// nowhere to go, which is how a study tool becomes a wall. It says how to ask.
    ///
    /// **Romaji is refused too**, and by design rather than by oversight. Accepting
    /// `doa wo akemasu` would mean the player never has to learn the kana, and the
    /// kana are the first thing this mode is for; transliterating it silently would
    /// be the same shortcut with the server's name on it. The Vault's teaching role
    /// offers romaji as an accessibility option for N5 and N4, and this is a
    /// considered disagreement with it, recorded in `PRD-MugenMonogatari.md` §8.1.
    public static let refusal = """
        日本語で書いてください。

        Write your move in Japanese — kana is enough, and it does not have to be \
        correct. If you are not sure how to say it, ask: start a line with 先生、 \
        and you will get an answer without the story moving.
        """
}
