/**
 * Tenant Shield - Core Application Logic
 * Handles questionnaire flow and CA Civil Code validation.
 */

const state = {
  currentStep: 1,
  totalSteps: 6,
  responses: {},
};

// DOM Elements
const form = document.getElementById("quizForm");
const steps = document.querySelectorAll(".step");
const nextBtn = document.getElementById("nextBtn");
const prevBtn = document.getElementById("prevBtn");
const progress = document.getElementById("progress");
const resultsView = document.getElementById("resultsView");

// Initialize
function init() {
  updateNavigation();
}

nextBtn.addEventListener("click", () => {
  if (state.currentStep < state.totalSteps) {
    changeStep(1);
  } else {
    processResults();
  }
});

prevBtn.addEventListener("click", () => changeStep(-1));

function changeStep(delta) {
  const formData = new FormData(form);
  const data = Object.fromEntries(formData.entries());

  // Hide current step
  steps[state.currentStep - 1].classList.remove("active");

  if (delta > 0) {
    // --- FORWARD LOGIC ---

    // If they said NO to the Inspection Offer (Step 2), skip Step 3 and 4
    if (state.currentStep === 2 && data.offeredInspection === "no") {
      state.currentStep = 5; // Jump straight to Itemized Statement
    }
    // If they declined the inspection (Step 3 "n/a"), skip Step 4
    else if (state.currentStep === 3 && data.receivedPreList === "n/a") {
      state.currentStep = 5;
    }
    // If they said NO to getting the list (Step 3 "no"), skip Step 4
    else if (state.currentStep === 3 && data.receivedPreList === "no") {
      state.currentStep = 5;
    } else {
      state.currentStep += delta;
    }
  } else {
    // --- BACKWARD LOGIC ---
    // We need to handle skips in reverse so the 'Back' button doesn't get stuck
    if (state.currentStep === 5) {
      if (data.offeredInspection === "no") {
        state.currentStep = 2;
      } else if (
        data.receivedPreList === "no" ||
        data.receivedPreList === "n/a"
      ) {
        state.currentStep = 3;
      } else {
        state.currentStep += delta;
      }
    } else {
      state.currentStep += delta;
    }
  }

  // Show new step and update UI
  steps[state.currentStep - 1].classList.add("active");
  updateNavigation();
}

function updateNavigation() {
  // Progress bar
  const percent = (state.currentStep / state.totalSteps) * 100;
  progress.style.width = `${percent}%`;

  // Buttons
  prevBtn.classList.toggle("invisible", state.currentStep === 1);
  nextBtn.innerText =
    state.currentStep === state.totalSteps ? "Analyze Case" : "Next";
}

function processResults() {
  const formData = new FormData(form);
  const data = Object.fromEntries(formData.entries());

  form.classList.add("hidden");
  resultsView.classList.remove("hidden");

  const violations = runLegalEngine(data);
  renderResults(violations);
}

function runLegalEngine(data) {
  const issues = [];
  const today = new Date();
  const moveOut = new Date(data.moveOutDate);
  const daysSinceMoveOut = Math.floor(
    (today - moveOut) / (1000 * 60 * 60 * 24),
  );

  // 1. Initial Inspection Notice Violation
  if (data.offeredInspection === "no") {
    issues.push({
      id: "NO_OFFER",
      title: "Mandatory Inspection Not Offered",
      code: "Civ. Code § 1950.5(f)(1)",
      severity: "high",
      advice:
        "The landlord failed to notify you in writing of your right to an initial inspection. This is a procedural violation of CA law.",
    });
  }

  // 2. The "Roadmap" Violation (List not provided)
  if (data.offeredInspection === "yes" && data.receivedPreList === "no") {
    issues.push({
      id: "NO_PRE_LIST",
      title: "Missing Preliminary Statement",
      code: "Civ. Code § 1950.5(f)(2)",
      severity: "critical",
      advice:
        "You had an inspection, but the landlord didn't give you a list of repairs. They generally cannot deduct for items not identified in that initial statement.",
    });
  }

  // 3. Denied Opportunity to Remedy
  if (data.timeToRemedy === "no") {
    issues.push({
      id: "NO_TIME",
      title: "Insufficient Time to Repair",
      code: "Civ. Code § 1950.5(f)",
      severity: "medium",
      advice:
        "The inspection must be timed to allow you to make repairs. Withholding the list until the last minute is considered 'bad faith'.",
    });
  }

  // 4. 21-Day Accounting Violation
  if (daysSinceMoveOut > 21 && data.receivedAccounting === "no") {
    issues.push({
      id: "OVER_21",
      title: "21-Day Deadline Expired",
      code: "Civ. Code § 1950.5(g)",
      severity: "critical",
      advice:
        "The landlord missed the strict 21-day window to return your deposit or accounting.",
    });
  }

  // 5. Photographic Evidence (AB 2801)
  if (data.hasPhotos === "no" && data.receivedAccounting === "yes") {
    issues.push({
      id: "NO_PHOTOS",
      title: "Missing Photo Evidence",
      code: "AB 2801 / § 1950.5",
      severity: "high",
      advice:
        "As of 2025/2026, landlords MUST provide photos. No photos usually means no valid deduction.",
    });
  }

  return issues;
}

function renderResults(violations) {
  let html = `<h2 class="text-2xl font-bold mb-6">Your Legal Analysis</h2>`;

  if (violations.length === 0) {
    html += `<p class="text-slate-300">No automatic statutory violations detected. You may still contest charges if they qualify as 'normal wear and tear.'</p>`;
  } else {
    violations.forEach((v) => {
      const color = v.severity === "critical" ? "red" : "blue";
      html += `
                <div class="mb-4 p-5 border-l-4 border-${color}-500 bg-slate-900/50 rounded-r-xl">
                    <div class="flex justify-between items-start">
                        <h3 class="font-bold text-${color}-400">${v.title}</h3>
                        <span class="text-xs font-mono text-slate-500">${v.code}</span>
                    </div>
                    <p class="text-sm text-slate-300 mt-2">${v.advice}</p>
                </div>
            `;
    });
  }

  html += `
    <div class="mt-8 space-y-3">
        <button onclick="handleGenerateLetter()" class="w-full py-4 bg-blue-600 hover:bg-blue-500 text-white rounded-xl font-bold shadow-lg transition-all">
            Generate Formal Demand Letter
        </button>
        <button onclick="location.reload()" class="w-full py-3 text-slate-500 hover:text-white transition">
            Restart Questionnaire
        </button>
    </div>
`;

  resultsView.innerHTML = html;
}

function generateDemandLetter(issues) {
  let letterBody = `[Your Name]\n[Your Current Address]\n\nDate: ${new Date().toLocaleDateString()}\n\nTo: [Landlord/Property Manager Name]\n\nRE: FORMAL DEMAND FOR RETURN OF SECURITY DEPOSIT\n\nDear [Landlord Name],\n\nI am writing to formally demand the return of my security deposit. Based on California Civil Code § 1950.5, the following issues were identified regarding my tenancy:\n\n`;

  if (issues.length === 0) {
    letterBody += `- I am entitled to a full refund of my deposit as the unit was returned in the same condition as received, minus ordinary wear and tear.\n\n`;
  } else {
    issues.forEach((issue) => {
      letterBody += `* ${issue.title.toUpperCase()}: ${issue.advice} (Violation of ${issue.code})\n\n`;
    });
  }

  letterBody += `Please send the full amount of $[Amount] to me within 10 days. If this is not resolved, I will proceed with a claim in Small Claims Court, where I will seek the deposit plus statutory damages of up to twice the amount of the deposit for bad faith withholding (Civ. Code § 1950.5(l)).\n\nSincerely,\n\n[Your Name]`;

  // CRITICAL: This return statement is what prevents the 'undefined' error
  return letterBody;
}

// This function collects the current state and triggers the letter generation
function handleGenerateLetter() {
  // 1. Get the current form data
  const formData = new FormData(document.getElementById("quizForm"));
  const data = Object.fromEntries(formData.entries());

  // 2. Get the list of legal issues
  const issues = runLegalEngine(data);

  // 3. Generate the actual text (This MUST return a string)
  const letterText = generateDemandLetter(issues);

  // 4. Send that string to the display function
  if (letterText) {
    displayLetterModal(letterText);
  } else {
    alert("Error: Could not generate letter text.");
  }
}

function displayLetterModal(text) {
  const modal = document.createElement("div");
  modal.id = "letterModal";
  modal.className =
    "fixed inset-0 bg-slate-950/90 backdrop-blur-md z-50 flex items-center justify-center p-4";
  modal.innerHTML = `
        <div class="bg-slate-800 border border-slate-700 w-full max-w-2xl rounded-2xl p-8 shadow-2xl">
            <h2 class="text-2xl font-bold mb-2 text-white">Your Demand Letter</h2>
            <p class="text-slate-400 text-sm mb-6">Review the text below. You will need to fill in the bracketed information like your name and the landlord's name.</p>
            
            <textarea id="letterArea" class="w-full h-80 bg-slate-900 border border-slate-700 rounded-xl p-4 font-mono text-sm text-blue-100 mb-6 focus:ring-2 focus:ring-blue-500 outline-none">${text}</textarea>
            
            <div class="flex flex-col sm:flex-row gap-4">
                <button onclick="copyToClipboard()" class="flex-1 py-4 bg-blue-600 hover:bg-blue-500 text-white rounded-xl font-bold transition-all">
                    Copy Text
                </button>
                <button onclick="document.getElementById('letterModal').remove()" class="flex-1 py-4 bg-slate-700 hover:bg-slate-600 text-white rounded-xl font-bold transition-all">
                    Close
                </button>
            </div>
        </div>
    `;
  document.body.appendChild(modal);
}

// Global helper for the copy button
window.copyToClipboard = function () {
  const textarea = document.getElementById("letterArea");
  textarea.select();
  navigator.clipboard.writeText(textarea.value);

  // Visual feedback
  const btn = event.target;
  const originalText = btn.innerText;
  btn.innerText = "Copied!";
  btn.classList.replace("bg-blue-600", "bg-green-600");
  setTimeout(() => {
    btn.innerText = originalText;
    btn.classList.replace("bg-green-600", "bg-blue-600");
  }, 2000);
};

// Helper to copy text
window.copyLetter = function () {
  const copyText = document.getElementById("letterArea");
  copyText.select();
  navigator.clipboard.writeText(copyText.value);
  alert("Letter copied to clipboard!");
};

init();
