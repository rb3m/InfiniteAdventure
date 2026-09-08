import Foundation
import SQLite3

/// SQLite passes a pointer to the bound bytes straight through, so it must be
/// told to copy them: the Swift `String` backing them may not outlive the call.
private let sqliteTransient = unsafeBitCast(-1, to: sqlite3_destructor_type.self)

public struct SQLiteError: Error, CustomStringConvertible {
    public let code: Int32
    public let message: String

    public var description: String { "SQLite error \(code): \(message)" }
}

/// A thin wrapper over the system `libsqlite3`, which the macOS SDK exposes as a
/// module — so the "no external dependencies" rule survives Phase 2 intact.
///
/// Deliberately not an actor. Every caller already runs its database work on a
/// `BlockingQueue`, and an actor would put the blocking `sqlite3_step` back on
/// the cooperative pool. `@unchecked Sendable` is sound *only* because access is
/// confined to the single serial queue of the store that owns the connection;
/// two stores wanting concurrent access open two connections and let WAL
/// arbitrate.
public final class SQLiteDatabase: @unchecked Sendable {
    private var handle: OpaquePointer?

    /// What a connection is for, which is the only thing that varies between them.
    public enum Mode: Sendable {
        /// The live service connection: WAL, so a reader never blocks the writer.
        case service
        /// A backup destination: a rollback journal instead of WAL, so the
        /// finished file stands alone with no `-wal`/`-shm` beside it.
        case snapshot
    }

    public init(url: URL, mode: Mode = .service) throws {
        let flags = SQLITE_OPEN_READWRITE | SQLITE_OPEN_CREATE | SQLITE_OPEN_NOMUTEX
        let status = sqlite3_open_v2(url.path, &handle, flags, nil)

        guard status == SQLITE_OK else {
            let message = handle.map { String(cString: sqlite3_errmsg($0)) } ?? "unable to open \(url.path)"
            sqlite3_close_v2(handle)
            handle = nil
            throw SQLiteError(code: status, message: message)
        }

        try execute("PRAGMA busy_timeout = 5000;")

        switch mode {
        case .service:
            // WAL so a reader — the vector store, or the second connection a
            // backup opens — never blocks the writer.
            try execute("PRAGMA journal_mode = WAL;")
            try execute("PRAGMA synchronous = NORMAL;")
        case .snapshot:
            // A snapshot is written once and read by whoever restores it. WAL
            // would leave side-car files that `BackupManager` deliberately never
            // copies, so the one database it *writes* must not need them either.
            try execute("PRAGMA journal_mode = DELETE;")
        }
    }

    deinit {
        close()
    }

    /// Closes now rather than whenever the last reference happens to go.
    ///
    /// Needed exactly once — see `backup(to:)` — and needed there because "the
    /// connection is released at the end of this scope" is not something Swift
    /// promises, while "the side-car file is unlinked when the last connection
    /// to it closes" is something SQLite does. Relying on the first to get the
    /// second left an orphaned `-shm` beside every snapshot.
    ///
    /// Closing twice is safe: `sqlite3_close_v2` accepts a null handle, and any
    /// statement still outstanding keeps the connection alive as a zombie until
    /// it is finalised, which is the behaviour that call exists for.
    public func close() {
        sqlite3_close_v2(handle)
        handle = nil
    }

    public func execute(_ sql: String) throws {
        var errorMessage: UnsafeMutablePointer<CChar>?
        let status = sqlite3_exec(handle, sql, nil, nil, &errorMessage)

        guard status == SQLITE_OK else {
            let message = errorMessage.map { String(cString: $0) } ?? lastMessage
            sqlite3_free(errorMessage)
            throw SQLiteError(code: status, message: message)
        }
    }

    /// The first column of the first row, as text. For pragmas, which answer
    /// with a value rather than by taking effect silently.
    public func scalarText(_ sql: String) throws -> String {
        let statement = try prepare(sql)
        return try statement.step() ? statement.text(at: 0) : ""
    }

    public func prepare(_ sql: String) throws -> SQLiteStatement {
        var statement: OpaquePointer?
        let status = sqlite3_prepare_v2(handle, sql, -1, &statement, nil)

        guard status == SQLITE_OK, let statement else {
            throw SQLiteError(code: status, message: lastMessage)
        }

        return SQLiteStatement(handle: statement, database: self)
    }

    /// Runs `body` inside a transaction, rolling back if it throws. Used for the
    /// bulk paths — reindexing 500 sessions one autocommit at a time is 500 fsyncs.
    public func transaction<Result>(_ body: () throws -> Result) throws -> Result {
        try execute("BEGIN IMMEDIATE;")

        do {
            let result = try body()
            try execute("COMMIT;")
            return result
        } catch {
            try? execute("ROLLBACK;")
            throw error
        }
    }

    /// Copies this database into `destination` with SQLite's online backup API.
    ///
    /// Not a file copy, and the distinction is the whole reason this exists: the
    /// service holds `memory.sqlite3` open in WAL mode from two connections, and
    /// copying those bytes while a write is in flight captures a torn page or a
    /// database whose committed data is still sitting in a `-wal` nobody copied.
    /// The backup API reads through the same locking the writer uses, so what
    /// lands in `destination` is a consistent database whatever was happening.
    ///
    /// `-1` copies every page in one step rather than looping. A page-at-a-time
    /// backup restarts from the beginning whenever the source is written to
    /// underneath it, which on a busy database is a copy that never finishes.
    public func backup(to destination: URL) throws {
        let target = try SQLiteDatabase(url: destination, mode: .snapshot)

        guard let backup = sqlite3_backup_init(target.handle, "main", handle, "main") else {
            throw SQLiteError(code: sqlite3_errcode(target.handle), message: target.lastMessage)
        }

        let copied = sqlite3_backup_step(backup, -1)
        let finished = sqlite3_backup_finish(backup)
        target.close()

        guard copied == SQLITE_DONE else { throw error(copied) }
        guard finished == SQLITE_OK else { throw error(finished) }

        // `.snapshot` promises a file that stands alone, and until these lines it
        // did not deliver one. The backup API copies the source's *header* along
        // with its pages, so a copy of a WAL database is a WAL database whatever
        // the destination was opened as: the pragma `.snapshot` runs at open time
        // is overwritten by the copy a moment later. Reopening applies it again
        // against the header as it now stands, and that conversion is what
        // checkpoints the `-wal` back into the file.
        //
        // The `-shm` is then removed by hand, because the conversion does not
        // reliably take it — a snapshot directory listed by a test had one beside
        // every file. It is guarded on the mode the file *reports* rather than
        // the mode it was asked for: unlinking a `-wal` from a database that
        // really is still in WAL mode destroys every transaction sitting in it,
        // so this must never run on an assumption.
        let settled = try SQLiteDatabase(url: destination, mode: .snapshot)
        let mode = try settled.scalarText("PRAGMA journal_mode;")
        settled.close()

        guard mode.lowercased() != "wal" else { return }

        for suffix in ["-wal", "-shm"] {
            try? FileManager.default.removeItem(atPath: destination.path + suffix)
        }
    }

    /// Overwrites this database's contents with `source`, through the same
    /// backup API run the other way round.
    ///
    /// The obvious implementation — close the connection, copy the file over the
    /// old one, reopen — cannot work here: the service holds this database open
    /// in WAL mode, and a file that lands underneath a live connection leaves the
    /// `-wal` describing pages that no longer exist. Backing *into* the open
    /// connection goes through the same locking every writer uses, so the
    /// connection stays valid and every reader after it sees the restored world.
    ///
    /// The existence check is not defensive tidiness. `SQLITE_OPEN_CREATE` is in
    /// the open flags, so a path that is not there would be created as an empty
    /// database and then faithfully copied over a real campaign — a typo in a
    /// snapshot filename would silently delete the game.
    public func restore(from source: URL) throws {
        guard FileManager.default.fileExists(atPath: source.path) else {
            throw SQLiteError(code: SQLITE_CANTOPEN, message: "no snapshot at \(source.path)")
        }

        let origin = try SQLiteDatabase(url: source, mode: .snapshot)

        guard let backup = sqlite3_backup_init(handle, "main", origin.handle, "main") else {
            throw error(sqlite3_errcode(handle))
        }

        let copied = sqlite3_backup_step(backup, -1)
        let finished = sqlite3_backup_finish(backup)

        guard copied == SQLITE_DONE else { throw error(copied) }
        guard finished == SQLITE_OK else { throw error(finished) }
    }

    /// Opens `source`, copies it to `destination`, and closes again.
    ///
    /// The source is opened read-*write* even though nothing is written to it.
    /// A read-only connection to a WAL database needs the `-shm` file to already
    /// exist, which it does while the service is running and does not when
    /// `swiftblade backup` is run against a stopped one — the case where a
    /// backup matters most.
    public static func copy(from source: URL, to destination: URL) throws {
        try SQLiteDatabase(url: source).backup(to: destination)
    }

    /// The migration marker. Zero on a database this code has never touched.
    public var userVersion: Int32 {
        get {
            guard let statement = try? prepare("PRAGMA user_version;"), (try? statement.step()) == true else {
                return 0
            }
            return Int32(statement.int(at: 0))
        }
        set {
            try? execute("PRAGMA user_version = \(newValue);")
        }
    }

    fileprivate var lastMessage: String {
        handle.map { String(cString: sqlite3_errmsg($0)) } ?? "no connection"
    }

    fileprivate func error(_ code: Int32) -> SQLiteError {
        SQLiteError(code: code, message: lastMessage)
    }
}

/// One prepared statement. Bind indices are 1-based, column indices 0-based —
/// SQLite's convention, kept rather than papered over so the call sites read the
/// same as the C documentation.
public final class SQLiteStatement {
    private let handle: OpaquePointer
    private let database: SQLiteDatabase

    fileprivate init(handle: OpaquePointer, database: SQLiteDatabase) {
        self.handle = handle
        self.database = database
    }

    deinit {
        sqlite3_finalize(handle)
    }

    @discardableResult
    public func bind(_ value: String, at index: Int32) -> SQLiteStatement {
        sqlite3_bind_text(handle, index, value, -1, sqliteTransient)
        return self
    }

    @discardableResult
    public func bind(_ value: Int, at index: Int32) -> SQLiteStatement {
        sqlite3_bind_int64(handle, index, Int64(value))
        return self
    }

    @discardableResult
    public func bind(_ value: Double, at index: Int32) -> SQLiteStatement {
        sqlite3_bind_double(handle, index, value)
        return self
    }

    @discardableResult
    public func bind(_ value: Bool, at index: Int32) -> SQLiteStatement {
        sqlite3_bind_int64(handle, index, value ? 1 : 0)
        return self
    }

    /// Binds raw bytes. `SQLITE_TRANSIENT` again: the `Data` backing them is a
    /// local that will not outlive the call.
    @discardableResult
    public func bind(_ value: Data, at index: Int32) -> SQLiteStatement {
        value.withUnsafeBytes { buffer in
            _ = sqlite3_bind_blob(handle, index, buffer.baseAddress, Int32(buffer.count), sqliteTransient)
        }
        return self
    }

    /// Advances the statement. `true` means a row is available.
    @discardableResult
    public func step() throws -> Bool {
        let status = sqlite3_step(handle)

        switch status {
        case SQLITE_ROW: return true
        case SQLITE_DONE: return false
        default: throw database.error(status)
        }
    }

    /// Runs a statement expected to produce no rows.
    public func run() throws {
        while try step() {}
    }

    public func reset() {
        sqlite3_reset(handle)
        sqlite3_clear_bindings(handle)
    }

    public func text(at column: Int32) -> String {
        guard let bytes = sqlite3_column_text(handle, column) else { return "" }
        return String(cString: bytes)
    }

    public func int(at column: Int32) -> Int {
        Int(sqlite3_column_int64(handle, column))
    }

    public func double(at column: Int32) -> Double {
        sqlite3_column_double(handle, column)
    }

    public func bool(at column: Int32) -> Bool {
        sqlite3_column_int64(handle, column) != 0
    }

    public func blob(at column: Int32) -> Data {
        let count = Int(sqlite3_column_bytes(handle, column))
        guard count > 0, let bytes = sqlite3_column_blob(handle, column) else { return Data() }
        return Data(bytes: bytes, count: count)
    }
}
