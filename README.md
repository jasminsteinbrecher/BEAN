# Operation BEAN

Operation BEAN is a fictional lunar recovery game for ASCLEPIOS VII MCC training. Help BEAN recover seven systems, collect synthetic insignia, inspect Gregory and revisit transmissions in the mission log. The demo gives you a code for each phase. Official training results are recorded in Moodle.

## Local review

Use Node.js 24 LTS and a recent browser. Run the commands from this directory. On Windows use a local checkout if your shell cannot use a UNC share as a working directory.

```sh
npm ci
npm run dev
```

Open [the local demo](http://127.0.0.1:4173/operation-bean/). Select **Demo codes**, select **Use code** beside any phase, then **Unlock**. To see the independent recovery rules, start with the Final MCC Assessment. The build uses synthetic story and art. The public intro is shared with production.

```sh
npm test
npm run build:demo
npm run test:e2e
npm run build:production
npm run audit:dist
npm run preview
```

The browser runner uses installed Edge or Chrome. Set BEAN_BROWSER to a compatible Chromium executable if needed. Ports 4173 and 4176 are used for local preview and browser tests respectively. Screenshots go in the ignored review directory. On PowerShell, invoke npm.cmd if script execution blocks npm.ps1.

The production command by itself builds the locked launch configuration. After approved chapters are staged, run `npm run build:production -- private/staging` and audit again. Run one preview server at a time. The page uses relative paths and needs HTTPS on a deployed host. Deployment is manual and requires approval.

## Project map

- `src/` contains the static page, styles, original vector illustration, browser modules and public intro.
- `config/` contains design tokens and release templates. The private-input template is a local form.
- `tools/` contains the synthetic fixture generator, offline packager, allowlisted build and preview server.
- `tests/` contains Node contract tests and the local Chromium smoke test.
- `dist-demo/` is the synthetic review artifact. `dist/` is the production candidate.
- `private/` is an ignored local location for approved scripts, image exports, staging and code reports. Copy the canonical script into this directory only when authorised to prepare production content.

The browser stores validated reveals and settings in IndexedDB scoped to the campaign and build mode. Private browsing, origin changes and storage limits can affect persistence. Settings offers export, validated import with confirmation and reset. Exports contain unlocked art and story. Independently generated AES-256-GCM release keys are delivered as case-sensitive BEAN1 recovery codes. Codes are used locally to open only the requested bundle. Shared codes and editable saves are suitable for fictional progression. Moodle retains the authoritative training record.

See [Training Officer guide](docs/TO_GUIDE.md), [release checklist](docs/RELEASE_CHECKLIST.md), [decisions](docs/DECISION_LOG.md) and [test report](docs/TEST_REPORT.md).


## GitHub Pages branches

Develop on main. The gh-pages branch is the static publishing branch. It contains only the audited production artifact. Update it from a reviewed dist build when publishing a release.
