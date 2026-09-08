import Foundation

/// Terminal input for the creation wizard.
///
/// Phase 5 replaces every one of these with a form field. The shapes are chosen
/// with that in mind — a menu is a select, a slider is a range, free text is a
/// text field — so the browser version is a rendering job rather than a redesign.
enum Ask {

    /// A numbered menu with an "or type your own" escape.
    ///
    /// The escape is not a convenience, it is the point: a fixed genre list would
    /// quietly become the only worlds this game can produce.
    static func choice(_ question: String, options: [String], allowOther: Bool = true) -> String {
        while true {
            print("\n\(Ink.bold)\(question)\(Ink.reset)")
            for (index, option) in options.enumerated() {
                print("  \(index + 1). \(option)")
            }
            if allowOther { print("  \(Ink.dim)…or type anything else\(Ink.reset)") }
            print("> ", terminator: "")

            guard let line = readLine(strippingNewline: true)?.trimmingCharacters(in: .whitespaces) else {
                exit(0)
            }

            if let index = Int(line), (1...options.count).contains(index) {
                return options[index - 1]
            }
            if allowOther, !line.isEmpty {
                return line
            }
            print("\(Ink.dim)   Pick a number\(allowOther ? " or type something" : "").\(Ink.reset)")
        }
    }

    static func text(_ question: String, default fallback: String = "") -> String {
        print("\n\(Ink.bold)\(question)\(Ink.reset)")
        if !fallback.isEmpty { print("  \(Ink.dim)press enter for: \(fallback)\(Ink.reset)") }
        print("> ", terminator: "")

        guard let line = readLine(strippingNewline: true) else { exit(0) }
        let trimmed = line.trimmingCharacters(in: .whitespaces)
        return trimmed.isEmpty ? fallback : trimmed
    }

    static func number(_ question: String, range: ClosedRange<Int>, default fallback: Int) -> Int {
        while true {
            print("> \(question) \(Ink.dim)(\(range.lowerBound)-\(range.upperBound), enter for \(fallback))\(Ink.reset) ", terminator: "")
            guard let line = readLine(strippingNewline: true) else { exit(0) }

            let trimmed = line.trimmingCharacters(in: .whitespaces)
            if trimmed.isEmpty { return fallback }
            if let value = Int(trimmed), range.contains(value) { return value }
        }
    }

    static func confirm(_ question: String) -> Bool {
        print("\n\(Ink.bold)\(question)\(Ink.reset) \(Ink.dim)(y/n)\(Ink.reset) ", terminator: "")
        guard let line = readLine(strippingNewline: true) else { exit(0) }
        return line.lowercased().hasPrefix("y")
    }
}

extension Ink {
    static let bold = "\u{1B}[1m"
}
