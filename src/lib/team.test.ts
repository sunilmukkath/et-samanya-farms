import assert from "node:assert/strict";
import { test } from "node:test";
import { firstName, normalizeTeamEmail, parseTeamInput, parseTeamSeed, teamGrantsSignIn } from "./team.ts";

test("emails are lower-cased and checked", () => {
  assert.equal(normalizeTeamEmail("  Arjun.T@Gmail.com "), "arjun.t@gmail.com");
  assert.equal(normalizeTeamEmail(""), "");
  assert.equal(normalizeTeamEmail("not an email"), null);
});

test("the team form keeps known values and drops the rest", () => {
  const result = parseTeamInput({
    name: " Arjun ",
    email: "ARJUN@example.com",
    title: "Operations Executive",
    status: "nonsense",
    startedOn: "2026-12-28",
    monthlyPay: "15,000",
    dailyRate: "-5",
    modules: ["records", "admin", "social"],
  });
  assert.ok(result.ok);
  if (!result.ok) return;
  assert.equal(result.data.name, "Arjun");
  assert.equal(result.data.email, "arjun@example.com");
  assert.equal(result.data.status, "active");
  assert.equal(result.data.monthlyPay, 15000);
  assert.equal(result.data.dailyRate, null);
  assert.deepEqual(result.data.modules, ["records", "social"]);
});

test("the team form needs a name and a valid email", () => {
  assert.equal(parseTeamInput({ name: "" }).ok, false);
  assert.equal(parseTeamInput({ name: "Ravi", email: "ravi@" }).ok, false);
  assert.equal(parseTeamInput({ name: "Ravi" }).ok, true);
});

test("sign-in ends when someone has left or has no email", () => {
  assert.equal(teamGrantsSignIn({ email: "a@b.co", status: "active" }), true);
  assert.equal(teamGrantsSignIn({ email: "a@b.co", status: "leave" }), true);
  assert.equal(teamGrantsSignIn({ email: "a@b.co", status: "left" }), false);
  assert.equal(teamGrantsSignIn({ email: null, status: "active" }), false);
  assert.equal(teamGrantsSignIn(null), false);
});

test("first names for the greeting", () => {
  assert.equal(firstName("Arjun Thilakan"), "Arjun");
  assert.equal(firstName(""), "");
});

test("parseTeamSeed reads people from the setting", () => {
  const people = parseTeamSeed(
    " Asha | Asha@Example.com | Operations Executive | 2026-12-28 ;bad|not-an-email\nNo Email|\nasha dup|asha@example.com",
  );
  assert.equal(people.length, 1);
  assert.equal(people[0].name, "Asha");
  assert.equal(people[0].email, "asha@example.com");
  assert.equal(people[0].title, "Operations Executive");
  assert.equal(people[0].startedOn, "2026-12-28");
  assert.equal(people[0].status, "active");
  assert.deepEqual(parseTeamSeed(""), []);
  assert.deepEqual(parseTeamSeed(undefined), []);
});
