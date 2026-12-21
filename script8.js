const feedbackForm = document.getElementById("feedbackForm");
const alertContainer = document.getElementById("alertContainer");

function showAlert(message, type) {
  alertContainer.innerHTML = "";

  const alertDiv = document.createElement("div");
  alertDiv.className = `alert alert-${type} alert-dismissible fade show`;
  alertDiv.setAttribute("role", "alert");
  alertDiv.textContent = message;

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "btn-close";
  closeBtn.setAttribute("data-bs-dismiss", "alert");
  closeBtn.setAttribute("aria-label", "Close");

  alertDiv.appendChild(closeBtn);
  alertContainer.appendChild(alertDiv);
}

feedbackForm.addEventListener("submit", function (event) {
  event.preventDefault();

  const name = document.getElementById("patientName").value.trim();
  const email = document.getElementById("patientEmail").value.trim();
  const feedback = document.getElementById("patientFeedback").value.trim();

  if (!name || !email || !feedback) {
    showAlert("Error: Please fill in all fields before submitting your feedback.", "danger");
    return;
  }

  showAlert(
    `Thank you, ${name}! Your feedback about City Care Hospital has been submitted successfully.`,
    "success"
  );
  feedbackForm.reset();
});