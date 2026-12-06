# Change the app name to MeditAItions

Rename the app everywhere it is currently presented as `MeditAItons` so the
correct name is `MeditAItions`.

Search the full codebase for the old name and update every occurrence that is
part of the application or its shipped metadata. This includes visible UI copy,
page titles, navigation, headers, footers, accessibility labels, SEO/social
metadata, manifests, configuration, and tests or snapshots that assert the app
name. Preserve the exact capitalization: `MeditAItions`.

Do not change unrelated words, identifiers, URLs, secrets, or historical files
that do not affect the application. Do not rename the repository or its local
directory unless that is required for the app itself to work.

### Check when done

- [ ] No occurrence of `MeditAItons` remains in application source files or
      shipped app metadata.
- [ ] Every user-facing instance of the app name reads exactly `MeditAItions`,
      including the browser/page title and accessibility text.
- [ ] Relevant tests, fixtures, and snapshots use `MeditAItions` and pass.
- [ ] The app builds successfully with no errors caused by the rename.
- [ ] A manual check of the primary app screens confirms that the old name is
      not visible anywhere.