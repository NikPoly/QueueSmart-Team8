// validate.test.js

const validate = require("../src/validate");

// register
describe("checkRegister", function () {
  const good = { name: "Jane Doe", email: "jane@example.com", password: "password1" };

  test("valid input passes", function () {
    expect(validate.checkRegister(good)).toEqual({});
  });

  test("name required and max 60", function () {
    expect(validate.checkRegister({ ...good, name: " " })).toHaveProperty("name");
    expect(validate.checkRegister({ ...good, name: "a".repeat(61) })).toHaveProperty("name");
  });

  test("email must be valid", function () {
    expect(validate.checkRegister({ ...good, email: "" })).toHaveProperty("email");
    expect(validate.checkRegister({ ...good, email: "nope" })).toHaveProperty("email");
  });

  test("password min 8 and must be a string", function () {
    expect(validate.checkRegister({ ...good, password: "short" })).toHaveProperty("password");
    expect(validate.checkRegister({ ...good, password: 12345678 })).toHaveProperty("password");
  });

  test("missing body fails everything", function () {
    const errors = validate.checkRegister(undefined);
    expect(errors).toHaveProperty("name");
    expect(errors).toHaveProperty("email");
    expect(errors).toHaveProperty("password");
  });
});

// login
describe("checkLogin", function () {
  test("valid input passes", function () {
    expect(validate.checkLogin({ email: "a@b.com", password: "x" })).toEqual({});
  });

  test("both fields required", function () {
    const errors = validate.checkLogin({ email: "", password: "" });
    expect(errors).toHaveProperty("email");
    expect(errors).toHaveProperty("password");
  });
});

// profile
describe("checkProfileUpdate", function () {
  test("empty body is valid (nothing to update)", function () {
    expect(validate.checkProfileUpdate({})).toEqual({});
    expect(validate.checkProfileUpdate(undefined)).toEqual({});
  });

  test("name, when present, is required and max 60", function () {
    expect(validate.checkProfileUpdate({ name: "" })).toHaveProperty("name");
    expect(validate.checkProfileUpdate({ name: "a".repeat(61) })).toHaveProperty("name");
    expect(validate.checkProfileUpdate({ name: "Valid Name" })).toEqual({});
  });

  test("phone, when present, is capped at 20 characters", function () {
    expect(validate.checkProfileUpdate({ phone: "a".repeat(21) })).toHaveProperty("phone");
    expect(validate.checkProfileUpdate({ phone: "555-1234" })).toEqual({});
    expect(validate.checkProfileUpdate({ phone: null })).toEqual({});
  });

  test("preferences, when present, is capped at 500 characters", function () {
    expect(validate.checkProfileUpdate({ preferences: "a".repeat(501) })).toHaveProperty("preferences");
    expect(validate.checkProfileUpdate({ preferences: "email-only" })).toEqual({});
  });
});

// service
describe("checkService", function () {
  const good = { name: "Tutoring", description: "Math help", duration: 30, priority: "high" };

  test("valid input passes", function () {
    expect(validate.checkService(good)).toEqual({});
  });

  test("name required and max 100", function () {
    expect(validate.checkService({ ...good, name: "" })).toHaveProperty("name");
    expect(validate.checkService({ ...good, name: "a".repeat(101) })).toHaveProperty("name");
    expect(validate.checkService({ ...good, name: "a".repeat(100) })).toEqual({});
  });

  test("description required", function () {
    expect(validate.checkService({ ...good, description: " " })).toHaveProperty("description");
  });

  test("description max 500", function () {
    expect(validate.checkService({ ...good, description: "d".repeat(500) })).not.toHaveProperty("description");
    expect(validate.checkService({ ...good, description: "d".repeat(501) })).toHaveProperty("description");
  });

  test("duration must be int 1-480", function () {
    expect(validate.checkService({ ...good, duration: 0 })).toHaveProperty("duration");
    expect(validate.checkService({ ...good, duration: 481 })).toHaveProperty("duration");
    expect(validate.checkService({ ...good, duration: 10.5 })).toHaveProperty("duration");
    expect(validate.checkService({ ...good, duration: "30" })).toHaveProperty("duration");
    expect(validate.checkService({ ...good, duration: 480 })).toEqual({});
  });

  test("priority optional but must be known", function () {
    expect(validate.checkService({ ...good, priority: undefined })).toEqual({});
    expect(validate.checkService({ ...good, priority: "urgent" })).toHaveProperty("priority");
  });
});
