import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanBirthdayGift, giftUntil, readBirthDate, writeBirthDate } from "../../src/utils/birthdayGift";

const born = (date: string) => readBirthDate(date) as Date;
const at = (iso: string) => new Date(`${iso}-05:00`); // hora de Ecuador
const window = { daysBefore: 3, daysAfter: 3 };
const base = { on: true, portion: 7, daysBefore: 3, daysAfter: 3, minOrder: 10, freeExtras: false, types: ["DELIVERY"] };

test("el regalo vale desde los días antes hasta los días después, con la hora de Ecuador", () => {
  const until = (iso: string) => giftUntil(born("1990-05-21"), window, at(iso));
  assert.equal(until("2027-05-17T23:59:00"), null);
  assert.equal(until("2027-05-18T00:01:00"), "2027-05-24");
  assert.equal(until("2027-05-24T23:59:00"), "2027-05-24");
  assert.equal(until("2027-05-25T00:01:00"), null);
  assert.equal(giftUntil(born("1990-05-21"), { daysBefore: 0, daysAfter: 0 }, at("2027-05-21T12:00:00")), "2027-05-21");
});

test("un cumpleaños cerca de Año Nuevo cruza de un año al otro", () => {
  assert.equal(giftUntil(born("1990-12-31"), window, at("2027-01-02T12:00:00")), "2027-01-03");
  assert.equal(giftUntil(born("1990-01-01"), window, at("2026-12-30T12:00:00")), "2027-01-04");
});

test("quien nació el 29 de febrero celebra el 28 en los otros años", () => {
  const day = { daysBefore: 0, daysAfter: 0 };
  assert.equal(giftUntil(born("2000-02-29"), day, at("2027-02-28T12:00:00")), "2027-02-28");
  assert.equal(giftUntil(born("2000-02-29"), day, at("2027-03-01T12:00:00")), null);
  assert.equal(giftUntil(born("2000-02-29"), day, at("2028-02-29T12:00:00")), "2028-02-29");
});

test("la fecha de nacimiento debe existir y ser de una persona viva", () => {
  const now = new Date("2026-12-25T12:00:00Z");
  assert.equal(writeBirthDate(readBirthDate("1990-05-21", now) ?? null), "1990-05-21");
  assert.equal(readBirthDate("", now), null);
  assert.equal(readBirthDate(null, now), null);
  for (const bad of ["1990-02-30", "2027-01-01", "1890-01-01", "21/05/1990", 5, "1990-5-1"]) assert.equal(readBirthDate(bad, now), undefined, String(bad));
});

test("las condiciones del local se revisan una por una", () => {
  assert.deepEqual(cleanBirthdayGift(base), { gift: base });
  assert.deepEqual(cleanBirthdayGift(null), { gift: null });
  for (const change of [{ portion: 0 }, { daysBefore: 16 }, { daysAfter: 1.5 }, { minOrder: -1 }, { minOrder: 501 }, { types: [] }, { types: ["OTRO"] }]) {
    assert.ok("error" in cleanBirthdayGift({ ...base, ...change }), JSON.stringify(change));
  }
});
