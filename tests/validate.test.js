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
