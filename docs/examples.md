---
title: Practical examples
description:
  Watch an edit in the offline demo, fix a failing Node.js test and
  compare two approaches without losing the conversation.
---

# Practical examples

## Watch a file change on both screens

Start a fresh [offline demo](getting-started.md#try-the-offline-demo).
Enter these lines one at a time in svarness, not in your shell:

1. `/watch file greet.ts` pins the source. The function returns
   `"Hello"` without using the name.
2. `/web` opens the [same session](web.md) in a browser. Find the
   pinned file beside the chat, or below it on a narrow screen.
3. Send `fix the greeting` in the browser. The
   [demo edit](../packages/app/src/demo/edits.ts) changes the function
   to greet by name. Check the pinned file in the terminal and open
   the diff in the browser.
4. Run `/undo` in the terminal. The pinned file should show `"Hello"`
   again. `/widgets` lists the widget ID; `/unwatch` followed by that
   ID stops the [watch](widgets.md).

## Fix a failing test

This example uses a live [provider](providers.md) and Node's built-in
[test runner](https://nodejs.org/api/test.html). No project packages
are needed. In a POSIX shell, create a new folder with two files:

```sh
mkdir svarness-cart && cd svarness-cart
```

Only continue in the new, empty `svarness-cart` folder:

```sh
cat > total.mjs <<'EOF'
export function total(prices) {
  return prices.reduce((sum, price) => sum + price);
}
EOF
cat > total.test.mjs <<'EOF'
import assert from 'node:assert/strict';
import test from 'node:test';
import { total } from './total.mjs';

test('two items', () => assert.equal(total([25, 75]), 100));
test('empty cart', () => assert.equal(total([]), 0));
EOF
node --test total.test.mjs
```

Expect one pass and one failure: `reduce` has no initial value on an
empty array. Start `npx svarness@latest` in `svarness-cart`, then
choose a model with `/model`. Send this request:

> Read `total.mjs` and `total.test.mjs`. Fix the empty cart failure
> using `edit_file` on `total.mjs` only. Run
> `node --test total.test.mjs` and report the result. Don't install
> anything.

- Click `total.mjs` to [check the diff](file-edits.md). One fix is
  `prices.reduce((sum, price) => sum + price, 0)`.
- Open the [command output](shell.md). Look for two passing tests,
  zero failures and exit code 0. You can rerun the same test command
  in another terminal in `svarness-cart` to verify it yourself.

## Compare two fixes in separate conversations

Continue from the cart example. A
[session branch](undo-rewind-branch.md) separates the messages, not
the working files.

1. Run `/name Cart with reduce` to label the first conversation.
2. Run `/undo` and check that the original `reduce` call is back. If
   the file was skipped, inspect it before comparing fixes.
3. In the terminal, run `/rewind`, highlight the request that fixed
   the cart and press `b`. The new conversation starts just before
   that request.
4. Replace the restored draft with this request and send it:

> In `total.mjs`, replace `reduce` with a `for...of` loop starting
> from zero. Use `edit_file` and leave the tests alone. Run
> `node --test total.test.mjs`.

Both tests should still pass. Open `/history` to find the original
conversation and its branch. Resuming the original lets you compare
its recorded diff with the loop; it does not replace the loop on disk.
