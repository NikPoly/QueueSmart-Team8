// validate.js - backend input checks (same rules as the A2 forms)

// email
function isValidEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

// register
function checkRegister(body) {
  const errors = {};
  body = body || {};

  if (typeof body.name !== "string" || body.name.trim() === "") {
    errors.name = "Name is required.";
  } else if (body.name.trim().length > 60) {
    errors.name = "Name must be 60 characters or less.";
  }

  if (typeof body.email !== "string" || body.email.trim() === "") {
    errors.email = "Email is required.";
  } else if (!isValidEmail(body.email.trim())) {
    errors.email = "Enter a valid email address.";
  }

  if (typeof body.password !== "string" || body.password.length < 8) {
    errors.password = "Password must be at least 8 characters.";
  }

  return errors;
}

// login
function checkLogin(body) {
  const errors = {};
  body = body || {};

  if (typeof body.email !== "string" || body.email.trim() === "") {
    errors.email = "Email is required.";
  } else if (!isValidEmail(body.email.trim())) {
    errors.email = "Enter a valid email address.";
  }

  if (typeof body.password !== "string" || body.password === "") {
    errors.password = "Password is required.";
  }

  return errors;
}

// profile
function checkProfileUpdate(body) {
  const errors = {};
  body = body || {};

  if (body.name !== undefined) {
    if (typeof body.name !== "string" || body.name.trim() === "") {
      errors.name = "Name is required.";
    } else if (body.name.trim().length > 60) {
      errors.name = "Name must be 60 characters or less.";
    }
  }

  if (body.phone !== undefined && body.phone !== null) {
    if (typeof body.phone !== "string" || body.phone.trim().length > 20) {
      errors.phone = "Phone must be 20 characters or less.";
    }
  }

  if (body.preferences !== undefined && body.preferences !== null) {
    if (typeof body.preferences !== "string" || body.preferences.length > 500) {
      errors.preferences = "Preferences must be 500 characters or less.";
    }
  }

  return errors;
}

// service
function checkService(body) {
  const errors = {};
  body = body || {};

  if (typeof body.name !== "string" || body.name.trim() === "") {
    errors.name = "Service name is required.";
  } else if (body.name.trim().length > 100) {
    errors.name = "Service name must be 100 characters or less.";
  }

  if (typeof body.description !== "string" || body.description.trim() === "") {
    errors.description = "Description is required.";
  } else if (body.description.trim().length > 500) {
    errors.description = "Description must be 500 characters or less.";
  }

  if (typeof body.duration !== "number" || !Number.isInteger(body.duration)) {
    errors.duration = "Expected duration must be a whole number.";
  } else if (body.duration < 1 || body.duration > 480) {
    errors.duration = "Duration must be between 1 and 480 minutes.";
  }

  if (body.priority !== undefined && ["low", "medium", "high"].indexOf(body.priority) === -1) {
    errors.priority = "Priority must be low, medium, or high.";
  }

  return errors;
}

module.exports = {
  isValidEmail: isValidEmail,
  checkRegister: checkRegister,
  checkLogin: checkLogin,
  checkProfileUpdate: checkProfileUpdate,
  checkService: checkService
};
