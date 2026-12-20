// ==========================================
// 1. SLIDER OVERLAY LOGIC
// ==========================================
const signUpBtn = document.getElementById("signUpOverlayBtn");
const signInBtn = document.getElementById("signInOverlayBtn");
const container = document.getElementById("container");

const translate = message => window.BallaghPreferences?.t(message) || message;
const announce = message => {
    const status = document.getElementById("authStatus");
    status.textContent = translate(message);
    status.hidden = false;
};
const loginForm = document.getElementById("loginForm");
const registerForm = document.getElementById("registerForm");
const mobileSwitch = document.getElementById("authMobileSwitch");
const cancelPasswordAnimations = [];
let mobileSlideTimer;

function setMode(register) {
    if (register !== container.classList.contains("right-panel-active")) {
        cancelPasswordAnimations.forEach(cancel => cancel());
    }
    container.classList.toggle("right-panel-active", register);
    loginForm.inert = register;
    registerForm.inert = !register;
    const leftPanel = document.querySelector(".overlay-left");
    const rightPanel = document.querySelector(".overlay-right");
    leftPanel.inert = !register;
    rightPanel.inert = register;
    leftPanel.setAttribute("aria-hidden", String(!register));
    rightPanel.setAttribute("aria-hidden", String(register));
    const status = document.getElementById("authStatus");
    status.hidden = true;
    status.textContent = "";
    updateControlLabels();
    const url = new URL(location.href);
    if (register) url.searchParams.set("register", "true");
    else url.searchParams.delete("register");
    history.replaceState(null, "", url);
}
function updateControlLabels() {
    const register = container.classList.contains("right-panel-active");
    mobileSwitch.textContent = translate(register ? "Sign in" : "Create account");
    for (const eye of document.querySelectorAll(".eye-icon")) {
        eye.setAttribute("aria-label", translate(eye.getAttribute("aria-pressed") === "true" ? "Hide password" : "Show password"));
    }
}
function switchAndFocus(register) {
    if (mobileSwitch.getClientRects().length && !reducedMotion.matches) {
        container.dataset.sliding = "";
        clearTimeout(mobileSlideTimer);
        mobileSlideTimer = setTimeout(() => delete container.dataset.sliding, 650);
    }
    setMode(register);
    document.getElementById(register ? "regName" : "loginEmail").focus({preventScroll: true});
}
signUpBtn.addEventListener("click", () => switchAndFocus(true));
signInBtn.addEventListener("click", () => switchAndFocus(false));
mobileSwitch.addEventListener("click", () => {
    switchAndFocus(!container.classList.contains("right-panel-active"));
});
setMode(new URLSearchParams(location.search).get("register") === "true");
document.addEventListener("ballagh-language", updateControlLabels);

// ==========================================
// 3. EYE ANIMATIONS
// ==========================================
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const eyes = document.querySelectorAll(".eye-icon");
reducedMotion.addEventListener("change", () => {
    if (reducedMotion.matches) cancelPasswordAnimations.forEach(cancel => cancel());
});
document.addEventListener("mousemove", (e) => {
    if (reducedMotion.matches) return;
    eyes.forEach((eye) => {
        const rect = eye.getBoundingClientRect();
        if (rect.width === 0) return;

        const eyeCenterX = rect.left + rect.width / 2;
        const eyeCenterY = rect.top + rect.height / 2;
        const deltaX = e.clientX - eyeCenterX;
        const deltaY = e.clientY - eyeCenterY;
        const angle = Math.atan2(deltaY, deltaX);
        const maxRadius = 3.5;
        const distance = Math.min(Math.hypot(deltaX, deltaY) / 60, maxRadius);
        const moveX = Math.cos(angle) * distance;
        const moveY = Math.sin(angle) * distance;

        const pupil = eye.querySelector(".eye-pupil");
        if (pupil) pupil.style.transform = `translate(${moveX}px, ${moveY}px)`;
    });
});

function setupToggleAnimation(inputId, btnId) {
    const input = document.getElementById(inputId);
    const btn = document.getElementById(btnId);
    const overlay = document.createElement("span");
    overlay.className = "password-scramble";
    overlay.setAttribute("aria-hidden", "true");
    input.after(overlay);
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789@#$%&*";
    let timer;
    const updateEye = visible => {
        btn.classList.toggle("active", visible);
        btn.setAttribute("aria-pressed", String(visible));
        btn.setAttribute("aria-label", translate(visible ? "Hide password" : "Show password"));
    };
    const cancel = () => {
        clearInterval(timer);
        timer = undefined;
        overlay.textContent = "";
        input.classList.remove("scrambling");
        updateEye(input.type === "text");
    };
    cancelPasswordAnimations.push(cancel);
    input.addEventListener("input", cancel);
    window.addEventListener("pagehide", cancel);

    btn.addEventListener("click", () => {
        if (timer !== undefined) return;
        const visible = input.type === "password";
        const {selectionStart, selectionEnd, selectionDirection} = input;
        if (!visible) input.type = "password";
        updateEye(visible);
        const value = input.value;
        if (!value || reducedMotion.matches) {
            if (visible) input.type = "text";
            if (selectionStart !== null) input.setSelectionRange(selectionStart, selectionEnd, selectionDirection);
            return;
        }
        const {fontFamily, fontSize, fontWeight, lineHeight, letterSpacing, textAlign} = getComputedStyle(input);
        Object.assign(overlay.style, {fontFamily, fontSize, fontWeight, lineHeight, letterSpacing, textAlign});
        const letters = Array.from(value);
        input.classList.add("scrambling");
        let iterations = 0;
        const tick = () => {
            if (iterations >= letters.length) {
                if (visible) input.type = "text";
                cancel();
                if (selectionStart !== null) input.setSelectionRange(selectionStart, selectionEnd, selectionDirection);
                return;
            }
            overlay.textContent = letters.map((char, index) =>
                index < iterations ? (visible ? char : "*") : chars[Math.floor(Math.random() * chars.length)]
            ).join("");
            iterations += 0.5;
        };
        tick();
        timer = setInterval(tick, 30);
    });
    input.form.addEventListener("reset", () => {
        input.type = "password";
        cancel();
    });
}

setupToggleAnimation("loginPassword", "toggleLoginPassword");
setupToggleAnimation("regPassword", "toggleRegPassword");
setupToggleAnimation("regConfirmPassword", "toggleRegConfirm");

// ==========================================
// 4. FORM VALIDATION
// ==========================================
loginForm.addEventListener("submit", async function(e) {
    e.preventDefault();
    if (loginForm.inert) return;

    const email = document.getElementById("loginEmail").value.trim().toLowerCase();
    const password = document.getElementById("loginPassword").value;

    const button = loginForm.querySelector('[type="submit"]');
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    announce("Signing in...");
    try {
        const data = await ApiClient.login(email, password, document.getElementById('remember-session').checked);
        await ApiClient.setSession(data, document.getElementById('remember-session').checked);
        const report = new URLSearchParams(location.search).get("report");
        const params = new URLSearchParams(report || "");
        location.href = params.get("from") === "explore"
            ? "report.html?" + new URLSearchParams({from: "explore", lat: params.get("lat") || "", lng: params.get("lng") || ""})
            : "Profile.html";
    } catch (error) {
        announce(error.message || "Sign in failed");
    } finally {
        button.disabled = false;
        button.removeAttribute('aria-busy');
    }
});

registerForm.addEventListener("submit", async function(e) {
    e.preventDefault();
    if (registerForm.inert) return;

    const name = document.getElementById("regName").value.trim();
    const email = document.getElementById("regEmail").value.trim().toLowerCase();
    const phone = document.getElementById("regPhone").value.trim();
    const password = document.getElementById("regPassword").value;
    const confirmPassword = document.getElementById("regConfirmPassword").value;

    const phoneRegex = /^(010|011|012|015)[0-9]{8}$/;
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!name) {
        announce("Enter your name");
        return;
    }

    if (!emailRegex.test(email)) {
        announce("Invalid email address");
        return;
    }

    if (!phoneRegex.test(phone)) {
        announce("Invalid phone number");
        return;
    }


    if (password.length < 4) {
        announce("Password must be at least 4 characters");
        return;
    }

    if (password !== confirmPassword) {
        announce("Passwords do not match");
        return;
    }

    const button = registerForm.querySelector('[type="submit"]');
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    announce("Creating account...");
    try {
        await ApiClient.register({name, email, phone, password});
        registerForm.reset();
        setMode(false);
        announce("Account created successfully. Please sign in.");
        document.getElementById("loginEmail").value = email;
    } catch (error) {
        announce(error.message || "Registration failed");
    } finally {
        button.disabled = false;
        button.removeAttribute('aria-busy');
    }
});
