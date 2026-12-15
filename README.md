# Puffin — Unit Projection

A web app for projecting and monitoring flows over time: money, but also any quantity (tons of wheat, units, hours).

## Look

The app's format follows Cuckoo (walidelasmar/cuckoo): Inter type, a pale grey page with navy text, an indigo primary colour, a navy sidebar with icons, 30px bold page titles, framed tables with a tinted header, a right-hand sheet over a dark overlay for the Trend Builder, white dialogs, and 8px corners. The six labels and the capsules keep their own colours.

## Trends

A navy navigation pane on the left holds the app's pages: **Divisions** (org-chart pictogram), **Trends** and **Scenarios** (empty for now). **Trends** lists the trends you have built, in a table: **Name**, **Division**, **Category** and **Account** (each with its pictogram: a house, a closed folder and an open folder, filled from the trend's capsules, in pink when they no longer match the Divisions page), **Status** (the six pictograms in two rows, Home, Account, Dependency over Value, Money, Timing, grey or lit as in the Trend Builder) and **Description**. The search bar above the table filters the list as you type (by name, description, division, category or account). Click **New trend** to start one (the cursor goes into its name), or click a row to open it (the cursor stays out of the name, so nothing is typed into it by accident). At the right end of each row, **Duplicate** copies the trend just below the original (and any earlier copies) and **Delete** removes it after "Are you sure you want to delete *name*?" with **Cancel** and **Delete**. Copies are named like files: *name* (2), then (3) and so on; copying "Rent (2)" gives "Rent (3)", never "Rent (2) (2)". Trends are kept in this browser for now (localStorage).

A trend opens in the **Trend Builder**, a pane that slides in from the right over the page, which greys out behind it. Next to the trend's name:

- **Undo** (curved arrow) is grey until you change the name or the description. Clicking it puts both back as they were when you opened the trend.
- **Cash / credit**: the switch in the lower left corner of the text box says whether the trend is a cash transaction (left, paper-dollar pictogram, "Cash transactions") or a credit transaction (right, card pictogram, "Credit transactions"); a new trend always starts on cash. The toggle only appears once the trend is financial (the **Money** label is lit); if the amounts that made it financial are removed, it goes back to cash and hides again. Hovering a pictogram names it; clicking a pictogram or the switch sets it. It is saved with the trend, counts as a change (Undo puts it back) and does not change the projection yet.
- **Close** (×) closes the pane straight away if nothing changed. If something changed, it asks "Save changes to *name*?" with **Cancel**, **Don't save** and **Save**. Opening another trend while there are changes asks the same.

## Divisions

The second page in the navigation pane lists every division of the business with its chart of accounts, in the QuickBooks Online structure: the 15 QBO account types (Bank, Accounts receivable, Other Current Assets, … Expenses, Other Income, Other Expense), each account with a number, a name and a QBO detail type. The app starts with **Puffin New York** and **Puffin San Francisco**, each with a generic QBO chart (`src/accounts.js`). Divisions are kept in this browser for now (localStorage).

- Each division starts closed; the arrow on its right opens it. The search bar filters divisions and accounts as you type and opens the divisions it finds.
- **New Division** asks for a name; the Create Division button stays off while the name is empty or already used. **Import QBO chart of accounts** reads an Account List exported from QBO (CSV, or Excel through SheetJS, loaded when needed; `src/qbo-import.js`). Without an import, the division starts with the QBO categories and no accounts.
- Click a division's name or any account field (number, name, detail type) to edit it; Enter saves, Escape cancels. A division can't take another division's name, and within a division no two accounts can share a name or a number: the field turns red with the reason, and leaving it puts the old value back.
- The **+** at the right of each category adds an account to it (name must be new in the division; it is numbered after the others of that category). The bin icon on each account deletes it after "Are you sure you want to delete *name*?"; the bin icon left of a division's arrow deletes the whole division, after the same warning. The copy icon left of that bin duplicates the division with all its accounts, named the same way as trend copies (*Puffin New York (2)*, then (3)); rename it by clicking its name.

## Describe a flow in your own words

Type a description such as:

> I pay rent once a month, on the 15th. It's $2000 and it's due to increase by $500 in January 2027.

As you type, the words that say **when** are wrapped in Timing capsules (`#40CFFF`) and the words that say **how much** in Value capsules (`#FF8F6C`), or Money capsules (`#00B8B1`) for amounts in a currency. A value capsule always holds its unit too: "3 tons", "$2000", "300 croissants". The app uses one unit at a time, and it can be anything (a currency, a weight, a length, items...).

- **Click a capsule** to change it. In a value capsule only the number is selected and edited; the unit stays ("3 tons" → "250 tons"). If the new value can't be understood 2 seconds after you stop typing in it, the capsule turns pink (`#FF7F97`).
- **Backspace right after a capsule, or Delete right before it,** erases it like normal text, one character at a time. The capsule disappears, and a new one is drawn whenever the remaining words still read as a value or a timing ("3 tons" → "3 ton" → "3").

The trend's name is editable, and the cursor starts there when a trend opens (Tab to it selects all of it); press Enter to move to the text box.

Under the text box, six labels, each with a pictogram, light up in their colour when the text declares what they stand for; the capsules for it use the same colour:

| Label | Pictogram | Colour | Lights up when / capsules |
|---|---|---|---|
| **Division** | a house | `#00077D` | a division is declared; division capsules |
| **Account** | a credit card | `#00077D` (same as Division) | a division, category and account that fit together are declared; category and account capsules |
| **Inter-division** | two dots joined by an arrow | `#00077D` | a valid "->" destination division is declared |
| **Dependency** | a cog | `#6A17E8` | a dependency ending with a trend is declared; dependency capsules |
| **Value** | a weight | `#FF8F6C` | the text gives a quantity; value capsules that aren't money |
| **Timing** | a clock | `#40CFFF` | the text says when; timing capsules |

The trend's name is shown in `#00077D`. The bar chart's bars follow the same colours: `#00B8B1` (Money) for a financial trend, `#FF8F6C` (Value) for other quantities.

To classify a trend against the Divisions page, type **/** (at the start of a word, or right after one of these capsules). Each **/** opens the next level the trend hasn't declared yet:

- first the **divisions**: the pick replaces the `/` and goes in a Home-coloured capsule (`#00077D`), and **Division** turns on;
- then that division's **categories** (the QBO account types), in an capsule in the Division colour (`#00077D`);
- then that category's **accounts**, in an Account-coloured capsule. With a division, a category and an account that fit together, **Account** turns on.
- With all three declared, **/** shows "Classification already established. Create a dependency instead?" with **Cancel** (keeps the `/`; Escape) and **Yes** (turns the `/` into `d/` and opens the dependency list; Enter) instead of a list.

A category or an account picked right after the capsule before it keeps the `/` between them (`Puffin New York/Expenses/Rent & Lease`); picked elsewhere, it replaces the `/`. Letters typed after a `/` narrow the list; arrow keys move, Enter or Tab (or a click) picks, Escape closes and keeps the text. A `/` inside a word (`and/or`) does nothing.

Clicking any of these capsules lists its level again, to switch (Ctrl/Cmd+Z undoes it); Backspace right after one (or Delete right before it) deletes it in one stroke; the `/` around it stays and goes with the next stroke. They are saved with the trend. When something stops fitting, its capsule turns pink and the labels grey out again: an inconsistent division greys out **Division** and **Account**; an inconsistent category or account greys out **Account**. That includes divisions, categories or accounts renamed or deleted in the Divisions page.

To declare that the trend depends on another trend, type **d/** (at the start of a word). The list shows the divisions, then the trends that have no division. After a division, **/** lists that division's categories, then its trends with no category; after a category, **/** lists the trends in that category. Every pick joins one Dependency-coloured capsule (`#6A17E8`), with the `/` kept between levels (`Puffin New York/Expenses/NY shop rent`), and **Dependency** turns on once it ends with a trend. A capsule longer than 40 characters shows its start and end with `...` in the middle (`Puffin San Francisc...rent and utilities`); hovering shows all of it. Backspace right after it removes its last level, one per stroke. It is saved with the trend; it turns pink if a division, category or trend in it no longer exists, moved or was renamed. A trend never appears in its own list.

### Trends computed from other trends

The trends in dependency capsules are this trend's **roots**: one or several series of dated quantities it is computed from. Claude is told which capsule is which (A for the first, B for the second, ...) and reads the text into a formula; the engine (`src/derived.js`) does every number from the roots' own series:

- **Simple arithmetic**, date by date: "*A* x2 + *B*" adds, on each date, twice what A has that day and what B has that day (a root with nothing on a date counts as 0). `+ - * / ( )` and `%` work.
- **Per-period relationships**: "Puffin New York pays 15% x *A* in taxes on a quarterly basis. The money is paid 15 days after the end of the quarter." adds up A within each quarter first, takes 15% of the total, and puts it 15 days after the quarter ends. Periods can be weeks, months, quarters, semesters (January–June, July–December) or years, and the delay can be in months and days ("one month after the end of the semester": 30 June → 31 July). Whenever the text says the result happens once per period, it is one result per period, whatever the roots' own frequency; a period the engine doesn't know is reported, never replaced by a date-by-date calculation.

A root's quantities count as they are (a cost of $2,000 counts as 2000); the trend's own direction (paid or received) gives its sign. A root can itself be computed from other trends; a trend that ends up depending on itself has that part left out, with a note. Each trend saves what Claude read (its definitions, and where its timing and values are), so opening it again, or computing the trends that depend on it, needs no new reading; Claude is only asked again when the text changes. A trend saved before this was in place is read once, the first time it is opened or needed, and that reading is stored.

| Date | Value |
|---|---|
| Tue 15 Dec 2026 | −$2,000.00 |
| Fri 15 Jan 2027 | −$2,500.00 |
| … | |

It works the same for other quantities: "We deliver 40 tons of wheat at the end of every quarter" gives −40 t of wheat on 31 Dec, 31 Mar, 30 Jun…

## How it works

**The table shows what the Trend Builder found.** Each trend stores the labels the Trend Builder showed when it was saved (Division, Account, Inter-division, Dependency, Value and whether it is financial, Timing), and the Status column shows those instead of guessing again. They are kept up to date when a saved trend is opened and its reading changes (e.g. Claude's reading comes in), as long as nothing was edited. Labels that point at something else (a division, an account, another trend) also go grey if that thing no longer exists. A trend saved before labels were stored is worked out from its text until it is next opened.

**Formulas over money are money.** A dependency computed from a root in a currency is in that currency unless the description says otherwise: "taxes of 20% on [income]" is in USD when the income is. Claude is told so, and a derived definition read with no unit or a percentage takes the root's currency. Trends saved with older reading instructions are read again once, the next time they are opened.

**Value and money.** The Value label lights up as soon as a value is found: in `#FF8F6C` for a non-financial value, or in the money green `#00B8B1` with its pictogram replaced by a dollar sign when the value is financial (there is no separate Money label). The Status column in the Trends table does the same; its pictograms are Division, Account, Inter-division on the first row and Dependency, Value, Timing on the second. The text box uses 11 pt type.

**Long capsules are shortened.** Any capsule longer than 40 characters (value, timing, division/category/account, dependency, inter-division; a joined classification capsule counts as one) shows its start and end with "..." for the middle; hovering shows it in full. The full text stays in the description, and a capsule whose number is being edited is always shown whole.

**Inter-division trends ("->").** A financial trend between two divisions declares its other end with "->" at the start of a word (the app font, Inter, draws "->" as one arrow; the text itself keeps "->"). If the trend isn't financial yet (Money not lit), a warning says so: "Looks like you want to create an inter-division transaction, but this trend does not seem financial!" (OK, Enter or Escape closes it). A trend has only one destination division: a second "->" shows "This trend already goes to *division*. A trend can only have one destination division." instead. If it is financial, a list shows every division except the trend's own; the pick opens that division's categories straight away (as if "/" had been typed; closing that list takes the added "/" back out), and "/" after a category lists its accounts. Everything, the arrow included, sits in one capsule, white inside with a `#00077D` outline and regular (not bold) text: [->Puffin San Francisco/Income/Sales of Product Income]. Backspace right after it removes the last level; at a bare "->" the division list opens again. It is saved with the trend; a renamed or deleted division, category or account, or picking the trend's own division, turns it pink. It doesn't change the projection yet.

**Joined classification capsules.** A category picked with "/" right after a division joins it in one capsule of the Division colour, "/" between them: [Puffin New York/Expenses]. An account picked right after that category joins the same capsule: [Puffin New York/Expenses/Rent & Lease]. A category declared on its own (not right after the division) keeps its own capsule, and an account picked right after it joins that one: [Expenses/Rent & Lease]. Each name inside still opens its own list when clicked, and Backspace removes the last level together with the "/" before it.

**Money comes first.** Whenever a description makes it possible to compute a financial trend, that is the trend's end result; non-financial quantities are only intermediate steps. "Puffin New York produces 1000 pizzas per month, which bring a revenue of $20 each" is worked out as 1000 pizzas × $20 and projects a revenue of $20,000 a month. The same goes for costs ("40 tons of wheat a month at €300 a ton" → €12,000 a month out) and wages (staff × hours × hourly rate). A later change in the quantity or the price is applied to the amount. A non-financial trend is projected only when no money can be computed from the text. Trends saved before this rule are read again once, the next time they are opened.

1. **Instant capsules** (`src/indicators.js`, `src/capsules.js`). A local detector finds the timing and value words, with their positions, on every keystroke (English, French, Spanish). It is only a first guess. `capsules.js` keeps track of capsules you clicked and edited as the text around them changes, and dissolves a capsule into plain text when it is edited from outside.
2. **Interpret** (`src/interpret.js`). After a 0.6 s pause in typing, Claude reads the text, returns the exact timing and value words, and fills in a structured *definition*. Its capsules replace the instant guess. Earlier requests are cancelled when you keep typing, and results are cached per text.
3. **Project** (`src/schedule.js`). Deterministic code expands each definition into dated quantities. The table shows 12 months from today (3 months when something happens every day), or from the stated start, extended so every announced change is visible and there are at least 3 rows. The model never computes dates or totals.

A definition looks like this:

```json
{
  "label": "Rent", "direction": "out", "unit": "USD", "category": "Housing",
  "amount": 2000,
  "recurrence": { "frequency": "monthly", "interval": 1, "dayOfMonth": 15,
                  "month": null, "dayOfWeek": null,
                  "startDate": null, "endDate": null, "occurrences": null },
  "changes": [ { "effectiveFrom": "2027-01-01", "type": "add", "value": 500 } ]
}
```

Supported so far: one-off, daily (incl. every other day), weekly (incl. every N weeks), monthly, quarterly and yearly flows; a day of month (with 31st and "last day" clamped to short months) or day of week; start and end dates; a fixed number of payments; and step changes that set, add to or raise by a percentage from a given date. A single description can contain several flows; the table then gets an Item column. `unit` is an ISO 4217 code for money (shown as $2,000.00), otherwise free text such as "t of wheat".

## Structure

```
src/definition.js   definition format, normalization, validation, summary, quantity formatting
src/schedule.js     expands definitions into dated quantities, preview window, monthly summaries
src/indicators.js   instant timing / value detection with positions
src/capsules.js     capsule tracking for the editor (edits, pinning, HTML)
src/interpret.js    prompt + parsing of Claude's answer (model call is injected)
src/expression.js   safe arithmetic parser ("1 850 * 3"), kept for editing amounts later
server.js           local server: serves the app, POST /api/interpret calls the Claude API
index.html          the app
scripts/build-standalone.mjs   bundles the app into one file (dist/puffin.html)
test/               node:test suites
```

## Run

```bash
npm test                                   # Node 18+
ANTHROPIC_API_KEY=sk-ant-... npm start     # then open http://localhost:3000
```

The API key stays on the server and is never sent to the browser. Set `PUFFIN_MODEL` to change the model (default `claude-haiku-5-5`, chosen for speed since it runs while you type).
