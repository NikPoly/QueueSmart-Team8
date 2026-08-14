// crypto.test.js

const crypto = require("../src/crypto");

describe("hashPassword / verifyPassword", function () {
  test("hash is never the plain-text password", function () {
    const hash = crypto.hashPassword("mySecret123");
    expect(hash).not.toBe("mySecret123");
    expect(hash.indexOf("mySecret123")).toBe(-1);
  });

  test("hash has a salt:hash shape and two different hashes for the same password", function () {
    const a = crypto.hashPassword("sameInput1");
    const b = crypto.hashPassword("sameInput1");
    expect(a.split(":").length).toBe(2);
    expect(a).not.toBe(b); // random salt each time
  });

  test("verifyPassword accepts the correct password", function () {
    const hash = crypto.hashPassword("correct-horse-1");
    expect(crypto.verifyPassword("correct-horse-1", hash)).toBe(true);
  });

  test("verifyPassword rejects an incorrect password", function () {
    const hash = crypto.hashPassword("correct-horse-1");
    expect(crypto.verifyPassword("wrong-password", hash)).toBe(false);
  });

  test("verifyPassword rejects malformed stored values instead of throwing", function () {
    expect(crypto.verifyPassword("anything", "not-a-valid-hash")).toBe(false);
    expect(crypto.verifyPassword("anything", "")).toBe(false);
    expect(crypto.verifyPassword("anything", undefined)).toBe(false);
  });
});
