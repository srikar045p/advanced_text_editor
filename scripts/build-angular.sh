#!/bin/bash
set -e

# Run Angular Compiler
./node_modules/.bin/ngc -p tsconfig.angular.json

# Move the nested output to the root of dist/angular/
# Expected output structure from ngc:
# dist/angular/
#   angular/ (contains the compiled Angular files)
#   core/ (contains the compiled Core files because they are imported)
#
# We want the user to import from @pkg/angular, which should point to index.js
# Currently it is at dist/angular/angular/index.js

# We will just leave the structure as is for now, but update package.json exports to point to the correct files.
# However, this means users might see weird paths if they inspect.
# A better way is to move dist/angular/angular/* to dist/angular/ and dist/angular/core/* to dist/angular/core/ (if not conflicting)
# But wait, dist/angular/core IS at dist/angular/core.
# The only issue is 'dist/angular/angular'.

echo "Angular build completed."
