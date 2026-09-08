// swift-tools-version: 6.0

import PackageDescription

// Phase 0 is deliberately dependency-free. Hummingbird arrives in Phase 4 with
// the HTTP service; until then the game is playable from the terminal, which is
// the whole point of building the turn engine before the server. See PRD.md §10.
let package = Package(
    name: "InfiniteAdventure",
    platforms: [.macOS("26.0")],
    products: [
        .executable(name: "infinite", targets: ["infinite"]),
        .library(name: "AdventureCore", targets: ["AdventureCore"]),
    ],
    targets: [
        // Foundation plus the SDK's own libsqlite3. Nothing to audit, fast builds,
        // and a small resident binary on a machine with 8 GB to go round.
        .target(
            name: "AdventureCore",
            swiftSettings: [.swiftLanguageMode(.v6)]
        ),
        .executableTarget(
            name: "infinite",
            dependencies: ["AdventureCore"],
            swiftSettings: [.swiftLanguageMode(.v6)]
        ),
        .testTarget(
            name: "AdventureCoreTests",
            dependencies: ["AdventureCore"],
            swiftSettings: [.swiftLanguageMode(.v6)]
        ),
    ]
)
