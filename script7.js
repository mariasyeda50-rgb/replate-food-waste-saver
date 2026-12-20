// Name: Maria Syeda | Roll Number: [Your Roll Number]

// 3. Select all form elements using getElementById or querySelector
const registrationForm = document.getElementById("registrationForm");
const fullNameInput = document.getElementById("fullName");
const emailInput = document.getElementById("email");
const ageInput = document.getElementById("age");
const passwordInput = document.getElementById("password");
const courseSelect = document.getElementById("course");
const commentsBox = document.getElementById("comments");

const nameError = document.getElementById("nameError");
const emailError = document.getElementById("emailError");
const ageError = document.getElementById("ageError");
const passwordError = document.getElementById("passwordError");
const courseError = document.getElementById("courseError");
const commentsError = document.getElementById("commentsError");

const charCount = document.getElementById("charCount");
const clearBtn = document.getElementById("clearBtn");
const darkModeBtn = document.getElementById("darkModeBtn");
const confirmationBox = document.getElementById("confirmationBox");
const confirmationText = document.getElementById("confirmationText");
const registerAnotherBtn = document.getElementById("registerAnotherBtn");
const studentList = document.getElementById("studentList");

// Helper function to apply valid/invalid styling and error text (Requirement 5)
function setFieldStatus(inputElement, errorSpan, isValid, message) {
  if (isValid) {
    inputElement.style.borderColor = "green";
    errorSpan.textContent = "";
  } else {
    inputElement.style.borderColor = "red";
    errorSpan.textContent = message;
  }
}

// 4 & 5. Form submission and validation
registrationForm.addEventListener("submit", function (event) {
  // Stop the page from reloading
  event.preventDefault();

  let isFormValid = true;

  // Validate Full Name (must not be empty)
  const nameValue = fullNameInput.value.trim();
  if (nameValue === "") {
    setFieldStatus(fullNameInput, nameError, false, "Full name is required.");
    isFormValid = false;
  } else {
    setFieldStatus(fullNameInput, nameError, true, "");
  }

  // Validate Email (must contain "@" and ".")
  const emailValue = emailInput.value.trim();
  if (!emailValue.includes("@") || !emailValue.includes(".")) {
    setFieldStatus(emailInput, emailError, false, "Email must contain '@' and '.'.");
    isFormValid = false;
  } else {
    setFieldStatus(emailInput, emailError, true, "");
  }

  // Validate Age (must be between 17 and 60)
  const ageValue = Number(ageInput.value);
  if (ageInput.value.trim() === "" || isNaN(ageValue) || ageValue < 17 || ageValue > 60) {
    setFieldStatus(ageInput, ageError, false, "Age must be between 17 and 60.");
    isFormValid = false;
  } else {
    setFieldStatus(ageInput, ageError, true, "");
  }

  // Validate Password (at least 8 characters long)
  const passwordValue = passwordInput.value;
  if (passwordValue.length < 8) {
    setFieldStatus(passwordInput, passwordError, false, "Password must be at least 8 characters long.");
    isFormValid = false;
  } else {
    setFieldStatus(passwordInput, passwordError, true, "");
  }

  // Validate Course selection
  const courseValue = courseSelect.value;
  if (courseValue === "") {
    setFieldStatus(courseSelect, courseError, false, "Please select a course.");
    isFormValid = false;
  } else {
    setFieldStatus(courseSelect, courseError, true, "");
  }

  // Optional comments border validation feedback
  setFieldStatus(commentsBox, commentsError, true, "");

  // 6 & 7. If all fields are valid
  if (isFormValid) {
    // Hide the form and show confirmation div with student's name and selected course
    registrationForm.classList.add("hidden");
    confirmationText.textContent = `Registration successful! ${nameValue} has been enrolled in ${courseValue}.`;
    confirmationBox.classList.remove("hidden");

    // Add student's name as a new <li> in <ul> using createElement and appendChild
    const listItem = document.createElement("li");
    listItem.textContent = `${nameValue} — ${courseValue}`;
    studentList.appendChild(listItem);
  }
});

// 8. Keyup event on comments box (character counter + 100-character limit)
commentsBox.addEventListener("keyup", function () {
  if (commentsBox.value.length > 100) {
    commentsBox.value = commentsBox.value.substring(0, 100);
    commentsError.textContent = "Maximum limit of 100 characters reached.";
  } else {
    commentsError.textContent = "";
  }
  charCount.textContent = `${commentsBox.value.length} / 100 characters`;
});

// Function to clear all fields, borders, and error messages
function resetFormFields() {
  registrationForm.reset();

  const inputs = [fullNameInput, emailInput, ageInput, passwordInput, courseSelect, commentsBox];
  const errors = [nameError, emailError, ageError, passwordError, courseError, commentsError];

  inputs.forEach(function (field) {
    field.style.borderColor = "";
  });

  errors.forEach(function (span) {
    span.textContent = "";
  });

  charCount.textContent = "0 / 100 characters";
}

// 9. Clear button click handler
clearBtn.addEventListener("click", resetFormFields);

// Allow registering another student after confirmation
registerAnotherBtn.addEventListener("click", function () {
  resetFormFields();
  confirmationBox.classList.add("hidden");
  registrationForm.classList.remove("hidden");
});

// 10. Dark Mode toggle using classList
darkModeBtn.addEventListener("click", function () {
  document.body.classList.toggle("dark-mode");
  if (document.body.classList.contains("dark-mode")) {
    darkModeBtn.textContent = "Light Mode";
  } else {
    darkModeBtn.textContent = "Dark Mode";
  }
});