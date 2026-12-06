# Bedshock test reports

`reports.jsonl` is where test reports live until Bedshock has a real return path. One JSON
object per line, one line per report. `bedshock.html` reads it and renders it, newest first.

**For now there is one submitter and the transport is `git commit`.** Append a line, run the
check, commit, push. Nothing else writes to this file and the site has no form.

```bash
# append one line (or edit the file by hand), then:
node --test tools/bedshock-reports.test.mjs
git add docs/bedshock/reports.jsonl && git commit -m "Bedshock report: <device>, <version>"
```

## Rules

- **Append-only.** A report that turns out to be wrong is not edited. A later report disagrees
  with it, and the disagreement is the finding. That is the same rule bedshock's own
  `ledger/observations.jsonl` keeps.
- **`#` lines and blank lines are skipped**, so the file can carry its own header.
- **A rig that did not render is `INCONCLUSIVE`, not `NO`.** Never pick a real verdict for
  broken apparatus.
- **This file is public.** It deploys with the rest of `docs/`. Name a device by its model,
  not by anything that identifies a person or a household.

## A line

Shown wrapped here. In the file it is one line.

```json
{
  "schema": 1,
  "id": "2026-12-06-ipad-1",
  "at": "2026-12-06T20:00:00Z",
  "minecraft": "1.26.30",
  "platform": "ios",
  "device": "iPad, 10th generation",
  "subject": "github.com/discoverywritten/composable-portals@v0.110.0",
  "rig": "rc3c24c08",
  "results": [
    { "capability": "item.icon.animates_from_flipbook", "verdict": "YES", "outcome": "one_cycles" },
    { "capability": "render.attachable.reads_held_item_durability", "verdict": "NO",
      "note": "bar stays full at every durability" }
  ],
  "note": "Played about twenty minutes before the session."
}
```

| Field | Required | |
|---|---|---|
| `schema` | yes | `1` |
| `id` | yes | Unique in the file. Letters, digits, `.`, `_`, `-`. Date first reads well |
| `at` | yes | When the test was played, ISO 8601 with a timezone |
| `minecraft` | yes | The Minecraft version on the device, as the game shows it |
| `platform` | yes | `windows` · `ios` · `android` · `xbox` · `playstation` · `switch` · `bds` · `other` |
| `results` | yes | At least one. Each has `capability` and `verdict` |
| `results[].capability` | yes | A bedshock capability id, such as `item.max_durability.int16_ceiling` |
| `results[].verdict` | yes | `YES` · `NO` · `INCONCLUSIVE` |
| `results[].outcome` | | The declared outcome picked, for an eyes-only row |
| `results[].measurement` | | Any JSON. What was actually seen, when there is a number |
| `results[].note` | | Free text |
| `device` | | The hardware, by model |
| `subject` | | What was being tested: `<repo>@<tag>`, the same shape Waterfall's `sources.txt` uses |
| `rig` | | The bedshock catalog revision the build carried, such as `rc3c24c08` |
| `note` | | Free text about the whole session |

The shape follows the *completion manifest* in bedshock's `docs/PARTS.md` (which build, which
catalog revision, which needs it ran, what each said), so a report written here can later be
checked against the build and catalog it names, and folded into the ledger by pull request.
