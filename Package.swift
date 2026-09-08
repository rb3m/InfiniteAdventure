// swift-tools-version: 6.0

import PackageDescription

// Hummingbird 2 rather than Vapor: a thinner layer over SwiftNIO, a smaller
// resident footprint, and none of the ORM or queue machinery this service would
// never use. It is the only substantial dependency, and it arrives in Phase 4 as
// planned — the turn engine was built and played before any of it. See PRD.md §10.
let package = Package(
    name: "InfiniteAdventure",
    platforms: [.macOS("26.0")],
    products: [
        .executable(name: "infinite", targets: ["infinite"]),
        .library(name: "AdventureCore", targets: ["AdventureCore"]),
        .library(name: "AdventureServer", targets: ["AdventureServer"]),
    ],
    dependencies: [
        .package(url: "https://github.com/hummingbird-project/hummingbird.git", from: "2.9.0"),
    ],
    targets: [
        // Foundation plus the SDK's own libsqlite3. Nothing to audit, fast builds,
        // and a small resident binary on a machine with 8 GB to go round.
        .target(
            name: "AdventureCore",
            swiftSettings: [.swiftLanguageMode(.v6)]
        ),
        // The server knows about the game; the game knows nothing about HTTP.
        // That boundary is what let phases 1-3 be built and played with no
        // networking in the picture at all.
        .target(
            name: "AdventureServer",
            dependencies: [
                "AdventureCore",
                .product(name: "Hummingbird", package: "hummingbird"),
            ],
            swiftSettings: [.swiftLanguageMode(.v6)]
        ),
        .executableTarget(
            name: "infinite",
            dependencies: ["AdventureCore", "AdventureServer"],
            swiftSettings: [.swiftLanguageMode(.v6)]
        ),
        .testTarget(
            name: "AdventureCoreTests",
            dependencies: ["AdventureCore"],
            swiftSettings: [.swiftLanguageMode(.v6)]
        ),
        .testTarget(
            name: "AdventureServerTests",
            dependencies: [
                "AdventureServer",
                .product(name: "HummingbirdTesting", package: "hummingbird"),
            ],
            swiftSettings: [.swiftLanguageMode(.v6)]
        ),
    ]
)
