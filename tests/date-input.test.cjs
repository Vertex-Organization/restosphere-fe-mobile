const { test } = require("node:test");
const assert = require("node:assert/strict");
const d = require("../.cache/tests/src/features/reservations/date-input.js");

test("typed date digits gain separators left to right", () => {
  assert.equal(d.formatDateDigits("1"), "1");
  assert.equal(d.formatDateDigits("15"), "15");
  assert.equal(d.formatDateDigits("151"), "15/1");
  assert.equal(d.formatDateDigits("1512"), "15/12");
  assert.equal(d.formatDateDigits("15122026"), "15/12/2026");
  assert.equal(d.formatDateDigits("151220269"), "15/12/2026");
  // Deleting back over a separator never gets stuck on it.
  assert.equal(d.formatDateDigits("15/1"), "15/1");
  assert.equal(d.formatDateDigits("15/"), "15");
});

test("a digit that cannot start a day or month is padded with 0", () => {
  assert.equal(d.formatDateDigits("5"), "05");
  assert.equal(d.formatDateDigits("053"), "05/03");
  assert.equal(d.formatDateDigits("0522026"), "05/02/2026");
});

test("typed time digits read hh:mm", () => {
  assert.equal(d.formatTimeDigits("1930"), "19:30");
  assert.equal(d.formatTimeDigits("193"), "19:3");
  assert.equal(d.formatTimeDigits("9"), "09");
  assert.equal(d.formatTimeDigits("930"), "09:30");
  assert.equal(d.formatTimeDigits("19:"), "19");
});

test("only complete, real dates and times parse", () => {
  const at = d.parseDateTime("15/12/2026", "19:30");
  assert.equal(at.getFullYear(), 2026);
  assert.equal(at.getMonth(), 11);
  assert.equal(at.getDate(), 15);
  assert.equal(at.getHours(), 19);
  assert.equal(at.getMinutes(), 30);
  assert.equal(d.parseDateTime("31/02/2026", "19:30"), null);
  assert.equal(d.parseDateTime("15/12/2026", "24:00"), null);
  assert.equal(d.parseDateTime("15/12/20", "19:30"), null);
  assert.equal(d.dateText(at), "15/12/2026");
  assert.equal(d.timeText(at), "19:30");
  assert.equal(d.dateInputError("31/02/2026"), "Ngày này không có trên lịch.");
  assert.equal(d.dateInputError("15/12"), "Nhập đủ ngày theo dạng ngày/tháng/năm.");
  assert.equal(d.timeInputError("19:75"), "Giờ không hợp lệ (00:00 – 23:59).");
  assert.equal(d.timeInputError("19:30"), "");
});
