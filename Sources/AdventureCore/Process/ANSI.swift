import Foundation

/// Removes terminal colour and cursor escape sequences from CLI output.
///
/// Hand-rolled rather than regex-backed: this runs on every line of every
/// subprocess, a compiled `Regex` is awkward to hold as `Sendable` static
/// state, and the grammar is small enough that a scanner is both clearer and
/// cheaper. Mirrors SleekBlade's `ANSI_ESCAPE` pattern
/// (`\x1B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~])`).
public enum ANSI {

    public static func strip(_ text: String) -> String {
        // Overwhelmingly the common case: nothing to do, no allocation.
        guard text.utf8.contains(0x1B) else { return text }

        var output = String()
        output.reserveCapacity(text.count)

        var index = text.startIndex
        while index < text.endIndex {
            let character = text[index]

            guard character == "\u{1B}" else {
                output.append(character)
                index = text.index(after: index)
                continue
            }

            index = text.index(after: index)
            guard index < text.endIndex else { break }

            if text[index] == "[" {
                index = skipCSI(in: text, from: text.index(after: index))
            } else {
                // Two-character sequence: ESC followed by one byte.
                index = text.index(after: index)
            }
        }

        return output
    }

    /// Skips a CSI body: parameter bytes, then intermediate bytes, then one
    /// final byte. Returns the index just past the sequence.
    private static func skipCSI(in text: String, from start: String.Index) -> String.Index {
        var index = start

        while index < text.endIndex, ("0"..."?").contains(text[index]) {
            index = text.index(after: index)
        }
        while index < text.endIndex, (" "..."/").contains(text[index]) {
            index = text.index(after: index)
        }
        if index < text.endIndex {
            index = text.index(after: index)
        }

        return index
    }
}
