#!/bin/sh
# Runs the test suite.
#
# swift-testing ships inside CommandLineTools but is not on the default search
# path when Xcode itself is not installed, so the framework has to be pointed at
# explicitly — both to compile against and to load at runtime. With Xcode
# installed and selected, a bare `swift test` works and these flags are inert.
# This stays the safe entry point on either setup.
set -e

FRAMEWORKS=/Library/Developer/CommandLineTools/Library/Developer/Frameworks
LIBS=/Library/Developer/CommandLineTools/Library/Developer/usr/lib

swift test \
    -Xswiftc -F -Xswiftc "$FRAMEWORKS" \
    -Xlinker -F -Xlinker "$FRAMEWORKS" \
    -Xlinker -rpath -Xlinker "$FRAMEWORKS" \
    -Xlinker -rpath -Xlinker "$LIBS" \
    "$@"
