# Release validation

Widget 1.2.0 targets OmaCalendar 2.2.0 / IPC 2.4. The owner explicitly approved public release with the disclosed live-test limitations below. Historical 1.0.0 and 0.2.0 acceptance remain in Git history and do not approve the changed runtime.

Run `tests/run-portable.sh` and `tests/run.sh` against synthetic fixture data.
Record the tested commit and evidence in `stable-acceptance.json`. Repeat
install/upgrade/remove, restore, views, keyboard, mutations, resilience,
desktop handoff and theme/scale acceptance before marking the gates passed.
Never use the live daemon during automated testing.

After owner acceptance, the maintainer signs the immutable tag. Verify the
release archive checksums, provenance and SPDX attestations before publication.
Promote the release-only install branch only to that verified commit.

The app installer update follows the signed widget tag: update both pins in
`src/app/appcontroller.cpp` and `scripts/omacalendar-widgetctl`, their contract
tests, compatibility docs and changelog to v1.2.0 and its exact commit.
Do not invent a commit or change the installer to an unpublished target.

## Candidate validation (2026-12-22)

- Exact merged runtime: `5583f09f07de8101c043cdbafa4403518d18b0d1` (PR #32, squash of `10d0bd9`).
- Reference integration CI run `51170913958` (`current-omarchy`) and Secret scan run `51170913562` (`Gitleaks`) passed on PR #32.
- Portable suite passes, including 29 model tests, 5 keyboard tests, release contracts, and syntax.
- Signed published app contract verified: v2.2.0, commit `8d3e9af4aa88451dc37efaddf94aa862abf0c1a0`, IPC 2.4.
- Full suite passes all 17 IPC scenarios (including IPC 2.4 tasks and IPC 2.1 compatibility), Agenda, Default calendar, Read-only details, Tasks panel, and layout smokes at 100%, 125%, and 200%.
- Pre-tag deterministic archive rehearsal in a disposable clone produced byte-identical archives and passed `verify-package.sh` for `1.2.0`.

## Owner-approved limitations

The owner directed preparing `v1.2.0` for public release without repeating live workstation install/upgrade/remove, transactional restore, live mutation, or live desktop-handoff runs for this runtime. Those gates record explicit owner-approved limitations rather than claiming live runs were performed. Physical mixed-monitor testing was also not performed; automated layout and synthetic screenshot checks do not substitute for those live checks.

The artifacts gate records the successful pre-tag packaging rehearsal. Final signed assets, checksums, and attestations must be verified after the release workflow drafts them and before the draft is made public.
