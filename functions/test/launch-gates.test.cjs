const test = require("node:test");
const assert = require("node:assert/strict");
const { aiChat } = require("../lib/ai.js");
const { sendInviteEmail, onNotificationCreated, onInviteCreated } = require("../lib/email.js");

test("hosted AI never calls a provider while access is not enabled", async () => {
  await assert.rejects(Promise.resolve().then(() => aiChat.run({})), { code: "unauthenticated" });
  await assert.rejects(Promise.resolve().then(() => aiChat.run({ auth: { uid: "synthetic-user" } })), { code: "failed-precondition" });
});

test("hosted email transport reports not sent and both triggers are harmless", async () => {
  const replies = [];
  const response = {
    status(code) { this.code = code; return this; },
    json(body) { replies.push({ code: this.code, body }); },
  };
  await sendInviteEmail({ method: "POST" }, response);
  assert.equal(replies[0].code, 403);
  assert.equal(replies[0].body.sent, false);
  assert.equal(await onNotificationCreated.run({}), undefined);
  assert.equal(await onInviteCreated.run({}), undefined);
});
