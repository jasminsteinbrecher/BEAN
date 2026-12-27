# Release checklist

## Private preparation

- Confirm actual phases, approval, story copy, asset rights and metadata. Keep artwork, scripts and code reports private.
- Copy `config/private-content-input.template.json` to `private/content-input.json`. Remove `awardExample`. Set `approvedForProduction` and the selected chapter’s `approved` after review.
- Point `chapterScriptPath` and the optional `award.imagePath` at files within the input directory. Set `awardDecision` to `approved` with metadata, or to `none` with a null award. Later changes require a higher content version.
- Set approved HTTPS links in the public manifest template before initial staging. For an existing release update links in its staged manifest after verifying them.
- Use private directories with restrictive ACLs on Windows. The packer sets restrictive creation modes on systems that honour POSIX permissions. Preserve a restricted backup of the staging manifest, ciphertext and separate reports.

```sh
npm run validate:content -- --input private/content-input.json --chapter fundamentals
```

After explicit approval to generate the selected production code, run:

```sh
npm run pack:chapter -- --input private/content-input.json --chapter fundamentals --out private/staging --reports private/code-reports --authorised yes
npm run build:production -- private/staging
npm run audit:dist
npm run preview
```

The packer verifies a local decrypt and reports the code file path. Share the report’s code only through the approved private channel. When recovering from an interrupted pack, inspect the bundle and report privately before moving either out of staging. Existing files are protected from overwrite. Keep previous versions privately.

## Review and deployment

- Verify correct, incorrect and duplicate recovery on local HTTPS-equivalent localhost and on a phone. Check the chapter credit, image dimensions, alt, layout and both motion settings. Confirm links and data protections with MCC.
- Review dist and commit history before sharing. Run the audit and privately compare the candidate against the actual master files, codes and canonical spoiler text. The built-in audit checks the allowlist, envelope contracts and known indicators.
- Obtain explicit publication approval. Deploy only the contents of audited dist to the designated Pages repository or approved artifact. Configure hosting at release time and verify the actual HTTPS project path.
- Verify the live bundle before releasing its code in Moodle. Train the responsible TO, verify eligible and ineligible test roles, then approve the code-neutral announcement.
