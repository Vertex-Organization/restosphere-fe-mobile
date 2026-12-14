const { test } = require("node:test");
const assert = require("node:assert/strict");
const d = require("../.cache/tests/src/features/reservations/date-input.js");

const shown = (digits, mask) =>
  d
    .maskSlots(digits, mask)
    .map((s) => (s.kind === "empty" ? "_" : s.char))
    .join("");

test("digits fill the fixed mask left to right and separators stay put", () => {
  assert.equal(shown("", d.DATE_MASK), "__/__/____");
  assert.equal(shown("1", d.DATE_MASK), "1_/__/____");
  assert.equal(shown("111", d.DATE_MASK), "11/1_/____");
  assert.equal(shown("11122026", d.DATE_MASK), "11/12/2026");
  assert.equal(shown("03", d.TIME_MASK), "03:__");
  assert.equal(shown("0300", d.TIME_MASK), "03:00");
});

test("typed text keeps only the digits the mask can hold", () => {
  assert.equal(d.onlyDigits("11/12/20261", d.DATE_MASK), "11122026");
  // Deleting the last character of "11/12/2026" removes a digit, never a separator.
  assert.equal(d.onlyDigits("11/12/202", d.DATE_MASK), "1112202");
  assert.equal(d.maskText("1112", d.DATE_MASK), "11/12");
  assert.equal(d.maskText("111", d.DATE_MASK), "11/1");
  assert.equal(d.onlyDigits("03:001", d.TIME_MASK), "0300");
});

test("only complete, real dates and times parse", () => {
  const at = d.parseDateTime("11122026", "0300");
  assert.equal(at.getFullYear(), 2026);
  assert.equal(at.getMonth(), 11);
  assert.equal(at.getDate(), 11);
  assert.equal(at.getHours(), 3);
  assert.equal(at.getMinutes(), 0);
  assert.equal(d.parseDateTime("31022026", "1930"), null);
  assert.equal(d.parseDateTime("15122026", "2400"), null);
  assert.equal(d.parseDateTime("151220", "1930"), null);
  assert.equal(d.dateDigits(at), "11122026");
  assert.equal(d.timeDigits(at), "0300");
  assert.equal(d.dateInputError("31022026"), "Ngày này không có trên lịch.");
  assert.equal(d.dateInputError("1512"), "Nhập đủ ngày theo dạng ngày/tháng/năm.");
  assert.equal(d.timeInputError("1975"), "Giờ không hợp lệ (00:00 – 23:59).");
  assert.equal(d.timeInputError("1930"), "");
});
