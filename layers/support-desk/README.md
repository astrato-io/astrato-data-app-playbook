# Support Desk layer

The model behind [support-service-desk](../../examples/support-service-desk/): about 3,900
fictional bugs raised against a software product, their change history and comments, and the
people who raise, own and work on them.

| View | Table | Grain |
| --- | --- | --- |
| Bugs | `BUGS` (a view) | one row per bug as it is now: title, description, status, priority, assignee, reporter, story points, created / updated / resolved dates, days open |
| Bugs History | `BUGS_HISTORY` (a view) | one row per change to a bug: property, previous and current value, who, when, a readable message |
| Bugs Metadata Writeback Ct | `BUGS_METADATA_WRITEBACK_CT` | the change log the two views read: one row per property set, with creation and initial-value flags. The workflows append to it |
| Comments | `COMMENTS` | one row per comment, with `Is Deleted` |
| Priority, Status | `PRIORITY`, `STATUS` | lookups: priority 1 Low, 2 Medium, 3 High, 4 Critical; eight statuses from Backlog to Done, Rejected and Discontinued |
| Assignee, Reporters, Created By, Updated By, Changed By, CommentMadeBy | `USERS` | the same people table joined once per role, by email |
| Users Writeback | `USERS_WRITEBACK` | people added from the app |

13 views, 62 fields, 9 joins (all many-to-one), no stored dimensions, 9 measures, no stored business
questions ([questions.md](questions.md)) and 5 Business Workflows (`dataActions`, writeback mode
`dataActions`).

## Modelling choices

- **History is the source of truth.** Nothing updates a bug row. Every change, including creation,
  is a new row in `BUGS_METADATA_WRITEBACK_CT`; `BUGS` takes the newest row per property, and
  `BUGS_HISTORY` turns consecutive rows into "previous → current" changes. That gives every bug an
  audit trail for free and makes writes plain inserts.
- **People are joined per role.** `USERS` appears six times under different view names (Assignee,
  Reporters, Created By…), so a query can ask for the assignee's name and the reporter's name in the
  same row without the joins colliding.
- **Workflows hold the write SQL.** The five Business Workflows are virtual procedures: each
  validates its arguments (raising `ASTRATO_WF_ERROR` with a reason, which rolls the transaction
  back), inserts, and answers `{status, message, bugId}` as JSON in a `RESULT` row. Who is acting is
  bound from the signed-in viewer (`user.email`), never passed by the app.
- **Week measures are relative ranges.** `Raised bugs (L7D)`, `(PW)` and the resolved pair use
  relative date ranges (last 7 days, previous week) on `Created At` and `Resolved At`; they count
  against today, so they read zero once the data stops moving. The app computes its own window
  anchored on the latest date in the data instead (see the example's caveats).

## Workflows

| Workflow | Arguments | Writes |
| --- | --- | --- |
| `Update bug property` | `bugId`, `property`, `newValue` | one history row for Title, Description, Priority, Reporter, Assignee or Story Points |
| `Set bug status` | `bugId`, `newStatus` | the Status row, the Resolved rows when a bug becomes Done (or is reopened) and a "Changing status to" comment, in one transaction; a no-op if unchanged |
| `Add bug comment` | `bugId`, `commentText` | one row in `COMMENTS` |
| `Create bug` | `title`, `description`, `priority`, `reporter`, `assignee`, `storyPoints` | the creation event and the initial values; the id is one more than the highest in the log |
| `Add person` | `email`, `name`, `image` | one row in `USERS_WRITEBACK`; refuses a duplicate email |

## Recreate it

No data ships with it. Load your own tables shaped like [schema/ddl.sql](schema/ddl.sql), and write
the two views (`BUGS`, `BUGS_HISTORY`) over the change log: their SQL is not part of the layer and is
not included. Then recreate the layer from [layer.json](layer.json), pointing the views at your
schema (the workflow SQL names `BUG_REPORTER.` tables; change that too), set its writeback mode to
`dataActions`, and publish it. Profile your copy over MCP ([playbook step 1](../../playbook/1-read-the-layer.md))
before building on it.

## How this export was made

`layer.json` was assembled from the published layer's views, fields, joins, measure definitions and
workflow definitions as read over MCP; `layer.ossie.yaml` was projected from that file in the same
shape as the other layers' Ossie exports, not taken from the server's own export. Nine leftover
measures that nothing uses were not exported (week-to-date variants of the raised and resolved
counts, three "last update" measures, a copy of `No of bugs` and an empty indicator measure). The
weight parameter on `Bugs in Backlog` (default 1) was renamed to `Backlog Weight`.
