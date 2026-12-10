#!/usr/bin/env bash
# Vercel "Ignored Build Step" (vercel.json ignoreCommand). Runs in demos/, the project's Root Directory.
# Exit 0 = skip this deployment, exit 1 = build it.
#
# The demo site installs the editor from npm, so changes to the library source can't change it.
# Build only when something under demos/ changed since this branch's last successful deployment.

if [ -z "$VERCEL_GIT_PREVIOUS_SHA" ]; then
  echo "First deployment of this branch: build."
  exit 1
fi

if ! git cat-file -e "${VERCEL_GIT_PREVIOUS_SHA}^{commit}" 2>/dev/null; then
  echo "Previous deployment's commit is not in this clone: build to be safe."
  exit 1
fi

if git diff --quiet "$VERCEL_GIT_PREVIOUS_SHA" HEAD -- .; then
  echo "No changes in demos/ since $VERCEL_GIT_PREVIOUS_SHA: skip."
  exit 0
fi

echo "demos/ changed since $VERCEL_GIT_PREVIOUS_SHA: build."
exit 1
