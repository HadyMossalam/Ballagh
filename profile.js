document.addEventListener("DOMContentLoaded", async () => {
    const loading = window.BallaghLoading?.indicator('Loading profile');
    document.querySelector('main')?.prepend(...(loading ? [loading] : []));
    const usersKey = "siteUsers";
    const currentUserKey = "currentUser";
    const {user: verifiedUser, unavailable} = await BallaghSession.ready;
    const blockedContactsKey = "blockedContacts";
    const requestsKey = "assistanceRequests";
    const reportsKey = "issueReports";

    let selectedUserId = "";

    function read(key, fallback = []) {
        return JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback));
    }

    function write(key, value) {
        localStorage.setItem(key, JSON.stringify(value));
    }

    function getUsers() {
        const users = read(usersKey);
        const adminUser = {
            id: "USR-ADMIN",
            name: "System Admin",
            email: "admin@test.com",
            phone: "01000000000",
            password: "1234",
            role: "admin",
            status: "Active",
            createdAt: "2026-05-13",
            blockReason: ""
        };

        const existingAdminIndex = users.findIndex((user) => {
            return user.id === adminUser.id || String(user.email || "").toLowerCase() === adminUser.email;
        });

        if (existingAdminIndex === -1) {
            users.unshift(adminUser);
            write(usersKey, users);
            return users;
        }

        const existingAdmin = users[existingAdminIndex];
        const fixedAdmin = {
            ...existingAdmin,
            ...adminUser,
            name: existingAdmin.name || adminUser.name,
            createdAt: existingAdmin.createdAt || adminUser.createdAt
        };

        if (JSON.stringify(existingAdmin) !== JSON.stringify(fixedAdmin)) {
            users[existingAdminIndex] = fixedAdmin;
            write(usersKey, users);
        }

        return users;
    }

    function saveUsers(users) {
        write(usersKey, users);
    }

    function upsertUser(user) {
        const users = getUsers();
        const nextUsers = users.some((item) => item.id === user.id)
            ? users.map((item) => item.id === user.id ? { ...item, ...user } : item)
            : [...users, user];
        saveUsers(nextUsers);
    }

    async function hydrateFromBackend() {
        if (typeof ApiClient === "undefined" || window.location.protocol === "file:" || !ApiClient.token()) return;

        try {
            const me = {user: verifiedUser};
            if (!me.user) return;
            upsertUser(me.user);
            setCurrentUser(me.user);

            if (me.user.role === "admin") {
                const data = await ApiClient.adminUsers();
                saveUsers(data.users || []);
            }
        } catch (error) {
            console.warn("Using local profile data:", error.message);
        }
    }

    function getCurrentUser() {
        return JSON.parse(localStorage.getItem(currentUserKey) || "null");
    }

    function setCurrentUser(user) {
        localStorage.setItem(currentUserKey, JSON.stringify({
            id: user.id,
            name: user.name,
            email: user.email,
            phone: user.phone,
            role: user.role,
            status: user.status
        }));
    }

    function escapeHtml(value) {
        return String(value || "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");
    }

    function findCurrentFullUser() {
        const current = getCurrentUser();
        if (!current) return null;
        return getUsers().find((user) => user.id === current.id) || null;
    }

    function userRequestCount(user) {
        return read(requestsKey).filter((request) => {
            return request.phone === user.phone || String(request.email || "").toLowerCase() === user.email.toLowerCase();
        }).length;
    }

    function userReportCount(user) {
        return read(reportsKey).filter((report) => {
            return report.contact === user.phone || String(report.email || "").toLowerCase() === user.email.toLowerCase();
        }).length;
    }

    function isBlockedContact(email, phone = "", userId = "") {
        return read(blockedContactsKey).some((contact) => {
            const matchesContact = contact.email === email.toLowerCase() || contact.phone === phone;
            return matchesContact && contact.userId !== userId;
        });
    }

    function isValidEmail(email) {
        return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    }

    function isValidPhone(phone) {
        return /^(010|011|012|015)[0-9]{8}$/.test(phone);
    }

    function showLoggedOut() {
        document.getElementById("loggedOutState").style.display = "block";
        document.getElementById("userProfile").classList.remove("active");
        document.getElementById("adminProfile").classList.remove("active");

    }

    function renderUserProfile(user) {
        document.getElementById('heroName').textContent = user.name;
        document.getElementById('heroAvatar').textContent = user.name.charAt(0).toLocaleUpperCase();
        document.getElementById("userAvatar").innerText = user.name.charAt(0).toUpperCase();
        document.getElementById("userDisplayName").innerText = user.name;
        document.getElementById("userDisplayEmail").innerText = user.email;
        document.getElementById("basicName").innerText = user.name;
        document.getElementById("basicEmail").innerText = user.email;
        document.getElementById("basicPhone").innerText = user.phone;
        document.getElementById("basicRole").innerText = user.role;
        document.getElementById("profileName").value = user.name;
        document.getElementById("profileEmail").value = user.email;

        const status = document.getElementById("userStatus");
        status.innerText = user.status;
        status.classList.toggle("blocked", user.status === "Blocked");
    }
    function showSaveSuccess(message) {
        const status = document.getElementById('profileSaveStatus');
        status.textContent = message;
        status.hidden = false;
        status.classList.remove('is-visible');
        requestAnimationFrame(() => status.classList.add('is-visible'));
        clearTimeout(showSaveSuccess.timer);
        showSaveSuccess.timer = setTimeout(() => { status.hidden = true; }, 4000);
    }

    function renderAdminSummary() {
        const users = getUsers();
        document.getElementById("totalUsers").innerText = users.length;
        document.getElementById("activeUsers").innerText = users.filter((user) => user.status !== "Blocked").length;
        document.getElementById("blockedUsers").innerText = users.filter((user) => user.status === "Blocked").length;
        document.getElementById("totalRequests").innerText = read(requestsKey).length;
    }

    function statusPill(user) {
        const className = user.status === "Blocked" ? "status-pill blocked" : "status-pill";
        return `<span class="${className}">${escapeHtml(user.status)}</span>`;
    }

    function rolePill(user) {
        const className = user.role === "admin" ? "role-pill admin" : "role-pill";
        return `<span class="${className}">${escapeHtml(user.role)}</span>`;
    }

    function renderUsersTable() {
        const search = document.getElementById("userSearch").value.trim().toLowerCase();
        const users = getUsers().filter((user) => {
            return !search ||
                user.name.toLowerCase().includes(search) ||
                user.email.toLowerCase().includes(search) ||
                user.phone.includes(search);
        });
        const table = document.getElementById("usersTable");

        table.innerHTML = users.map((user) => `
            <button class="user-row ${user.id === selectedUserId ? "active" : ""}" type="button" data-user-id="${escapeHtml(user.id)}">
                <div class="user-row-top">
                    <div>
                        <strong>${escapeHtml(user.name)}</strong>
                        <p>${escapeHtml(user.email)} | ${escapeHtml(user.phone)}</p>
                    </div>
                    ${statusPill(user)}
                </div>
                ${rolePill(user)}
            </button>
        `).join("");

        document.querySelectorAll(".user-row").forEach((row) => {
            row.addEventListener("click", () => {
                selectedUserId = row.dataset.userId;
                renderUsersTable();
                renderControlPanel();
            });
        });
    }

    function renderControlPanel() {
        const panel = document.getElementById("controlPanel");
        const user = getUsers().find((item) => item.id === selectedUserId);

        if (!user) {
            panel.innerHTML = `<p class="empty-panel">Select a user to manage their data and block status.</p>`;
            return;
        }

        panel.innerHTML = `
            <h2>${escapeHtml(user.name)}</h2>
            ${statusPill(user)}

            <div class="detail-list">
                <div class="detail-row">
                    <span>Email</span>
                    <strong>${escapeHtml(user.email)}</strong>
                </div>
                <div class="detail-row">
                    <span>Phone</span>
                    <strong>${escapeHtml(user.phone)}</strong>
                </div>
                <div class="detail-row">
                    <span>Role</span>
                    <strong>${escapeHtml(user.role)}</strong>
                </div>
                <div class="detail-row">
                    <span>Joined</span>
                    <strong>${escapeHtml(user.createdAt)}</strong>
                </div>
                <div class="detail-row">
                    <span>Requests</span>
                    <strong>${userRequestCount(user)}</strong>
                </div>
                <div class="detail-row">
                    <span>Reports</span>
                    <strong>${userReportCount(user)}</strong>
                </div>
                <div class="detail-row">
                    <span>Block Reason</span>
                    <strong>${escapeHtml(user.blockReason || "None")}</strong>
                </div>
            </div>

            <form class="control-form" id="adminEditForm">
                <h3>Edit User Data</h3>
                <input type="text" id="adminEditName" value="${escapeHtml(user.name)}" placeholder="Name" required>
                <input type="email" id="adminEditEmail" value="${escapeHtml(user.email)}" placeholder="Email" required>
                <input type="text" id="adminEditPhone" value="${escapeHtml(user.phone)}" placeholder="Phone" required>
                <button class="soft-btn" type="submit">Save User Data</button>
            </form>

            <form class="control-form" id="roleForm">
                <h3>Admin Access</h3>
                <p class="form-note">Promote a trusted user so they can open admin profile and admin tracking pages.</p>
                <div class="action-row">
                    <button class="soft-btn" type="submit" ${user.role === "admin" ? "disabled" : ""}>Make Admin</button>
                    <button class="danger-btn" type="button" id="removeAdminBtn" ${user.role !== "admin" || user.id === getCurrentUser()?.id ? "disabled" : ""}>Remove Admin</button>
                </div>
            </form>

            <form class="control-form" id="blockForm">
                <h3>Block Program</h3>
                <textarea id="blockReason" rows="4" placeholder="Reason, for example: spam reports, fake requests, repeated no-show">${escapeHtml(user.blockReason || "")}</textarea>
                <div class="action-row">
                    <button class="danger-btn" type="submit" ${user.role === "admin" ? "disabled" : ""}>Block Email & Phone</button>
                    <button class="soft-btn" type="button" id="unblockBtn" ${user.role === "admin" ? "disabled" : ""}>Unblock User</button>
                </div>
            </form>
        `;

        document.getElementById("adminEditForm").addEventListener("submit", (event) => {
            event.preventDefault();
            saveAdminUserEdits(user.id);
        });

        document.getElementById("blockForm").addEventListener("submit", (event) => {
            event.preventDefault();
            blockUser(user.id);
        });

        document.getElementById("roleForm").addEventListener("submit", (event) => {
            event.preventDefault();
            updateUserRole(user.id, "admin");
        });

        document.getElementById("removeAdminBtn").addEventListener("click", () => {
            updateUserRole(user.id, "user");
        });

        document.getElementById("unblockBtn").addEventListener("click", () => {
            unblockUser(user.id);
        });
    }

    function refreshAdmin() {
        renderAdminSummary();
        renderUsersTable();
        renderControlPanel();
    }

    function updateCurrentUserIfNeeded(updatedUser) {
        const current = getCurrentUser();
        if (current && current.id === updatedUser.id) {
            setCurrentUser(updatedUser);
            renderUserProfile(updatedUser);
        }
    }

    async function saveAdminUserEdits(userId) {
        const users = getUsers();
        const user = users.find((item) => item.id === userId);
        const email = document.getElementById("adminEditEmail").value.trim().toLowerCase();
        const phone = document.getElementById("adminEditPhone").value.trim();
        const name = document.getElementById("adminEditName").value.trim();

        if (!name || !email || !phone) {
            alert("Name, email, and phone are required.");
            return;
        }

        if (!isValidEmail(email)) {
            alert("Enter a valid email.");
            return;
        }

        if (!isValidPhone(phone)) {
            alert("Enter a valid Egyptian phone number.");
            return;
        }

        if (users.some((item) => item.id !== userId && item.email.toLowerCase() === email)) {
            alert("Email is already used by another user.");
            return;
        }

        if (users.some((item) => item.id !== userId && item.phone === phone)) {
            alert("Phone is already used by another user.");
            return;
        }

        if (isBlockedContact(email, phone, userId)) {
            alert("This email or phone number is blocked.");
            return;
        }

        try {
            if (typeof ApiClient !== "undefined" && window.location.protocol !== "file:" && ApiClient.token()) {
                const data = await ApiClient.updateAdminUser(userId, { name, email, phone });
                Object.assign(user, data.user);
            } else {
                user.name = name;
                user.email = email;
                user.phone = phone;
            }

            saveUsers(users);

            if (user.status === "Blocked") {
                const blockedContacts = read(blockedContactsKey).filter((contact) => contact.userId !== user.id);
                blockedContacts.push({
                    userId: user.id,
                    email: user.email.toLowerCase(),
                    phone: user.phone,
                    reason: user.blockReason || "Blocked by admin",
                    blockedAt: new Date().toISOString().slice(0, 10)
                });
                write(blockedContactsKey, blockedContacts);
            }

            updateCurrentUserIfNeeded(user);
            refreshAdmin();
            alert("User data updated.");
        } catch (error) {
            alert(error.message);
        }
    }

    async function updateUserRole(userId, role) {
        const users = getUsers();
        const user = users.find((item) => item.id === userId);
        const current = getCurrentUser();

        if (!user) return;

        if (user.id === current?.id && role !== "admin") {
            alert("You cannot remove admin access from your own account.");
            return;
        }

        try {
            if (typeof ApiClient !== "undefined" && window.location.protocol !== "file:" && ApiClient.token()) {
                const data = await ApiClient.updateAdminUserRole(userId, role);
                Object.assign(user, data.user);
            } else {
                user.role = role;
            }

            saveUsers(users);
            updateCurrentUserIfNeeded(user);
            refreshAdmin();
            alert(role === "admin" ? "User is now an admin." : "Admin access removed.");
        } catch (error) {
            alert(error.message);
        }
    }

    async function blockUser(userId) {
        const users = getUsers();
        const user = users.find((item) => item.id === userId);

        if (!user || user.role === "admin") {
            alert("Admin accounts cannot be blocked.");
            return;
        }

        const reason = document.getElementById("blockReason").value.trim() || "Blocked by admin";
        try {
            if (typeof ApiClient !== "undefined" && window.location.protocol !== "file:" && ApiClient.token()) {
                const data = await ApiClient.blockUser(user.id, reason);
                Object.assign(user, data.user);
            } else {
                user.status = "Blocked";
                user.blockReason = reason;
            }

            saveUsers(users);

            const blockedContacts = read(blockedContactsKey);
            const withoutOld = blockedContacts.filter((contact) => {
                return contact.email !== user.email.toLowerCase() && contact.phone !== user.phone;
            });
            withoutOld.push({
                userId: user.id,
                email: user.email.toLowerCase(),
                phone: user.phone,
                reason,
                blockedAt: new Date().toISOString().slice(0, 10)
            });
            write(blockedContactsKey, withoutOld);

            refreshAdmin();
            alert("User blocked. Their email and phone number cannot sign in.");
        } catch (error) {
            alert(error.message);
        }
    }

    async function unblockUser(userId) {
        const users = getUsers();
        const user = users.find((item) => item.id === userId);

        if (!user) return;

        try {
            if (typeof ApiClient !== "undefined" && window.location.protocol !== "file:" && ApiClient.token()) {
                const data = await ApiClient.unblockUser(user.id);
                Object.assign(user, data.user);
            } else {
                user.status = "Active";
                user.blockReason = "";
            }

            saveUsers(users);

            const blockedContacts = read(blockedContactsKey).filter((contact) => {
                return contact.email !== user.email.toLowerCase() && contact.phone !== user.phone;
            });
            write(blockedContactsKey, blockedContacts);

            refreshAdmin();
            alert("User unblocked.");
        } catch (error) {
            alert(error.message);
        }
    }

    async function saveProfileField(field, value, confirmPassword) {
        const users = getUsers();
        const current = findCurrentFullUser();
        const useApi = typeof ApiClient !== "undefined" && window.location.protocol !== "file:" && ApiClient.token();

        if (!current) {
            alert("Please login first.");
            return;
        }

        if (!useApi && current.password !== confirmPassword) {
            alert("Password confirmation is incorrect.");
            return;
        }

        if (field === "email") {
            const email = value.toLowerCase();
            if (!isValidEmail(email)) {
                alert("Enter a valid email.");
                return;
            }
            if (users.some((user) => user.id !== current.id && user.email.toLowerCase() === email)) {
                alert("Email is already used.");
                return;
            }
            if (isBlockedContact(email, current.phone, current.id)) {
                alert("This email or phone number is blocked.");
                return;
            }
            if (useApi) {
                const data = await ApiClient.updateMe({ email, confirmPassword });
                current.email = data.user.email;
            } else {
                current.email = email;
            }
        }

        if (field === "name") {
            if (useApi) {
                const data = await ApiClient.updateMe({ name: value, confirmPassword });
                current.name = data.user.name;
            } else {
                current.name = value;
            }
        }

        const updated = users.map((user) => user.id === current.id ? current : user);
        saveUsers(updated);
        setCurrentUser(current);
        renderUserProfile(current);
        showSaveSuccess("Profile updated.");
    }

    document.getElementById("nameForm").addEventListener("submit", async (event) => {
        event.preventDefault();
        const name = document.getElementById("profileName").value.trim();
        const password = document.getElementById("nameConfirmPassword").value;

        if (!name) {
            alert("Enter a valid name.");
            return;
        }

        await saveProfileField("name", name, password);
        event.target.reset();
        document.getElementById("profileName").value = findCurrentFullUser().name;
    });

    document.getElementById("emailForm").addEventListener("submit", async (event) => {
        event.preventDefault();
        const email = document.getElementById("profileEmail").value.trim();
        const password = document.getElementById("emailConfirmPassword").value;

        await saveProfileField("email", email, password);
        event.target.reset();
        document.getElementById("profileEmail").value = findCurrentFullUser().email;
    });

    document.getElementById("passwordForm").addEventListener("submit", async (event) => {
        event.preventDefault();
        const users = getUsers();
        const current = findCurrentFullUser();
        const currentPassword = document.getElementById("currentPassword").value;
        const newPassword = document.getElementById("newPassword").value;
        const confirmNewPassword = document.getElementById("confirmNewPassword").value;
        const useApi = typeof ApiClient !== "undefined" && window.location.protocol !== "file:" && ApiClient.token();

        if (!current) {
            alert("Please login first.");
            return;
        }

        if (!useApi && current.password !== currentPassword) {
            alert("Current password is incorrect.");
            return;
        }

        if (newPassword.length < 4) {
            alert("New password must be at least 4 characters.");
            return;
        }

        if (newPassword !== confirmNewPassword) {
            alert("New password confirmation does not match.");
            return;
        }

        try {
            if (useApi) {
                await ApiClient.updatePassword({ currentPassword, newPassword });
            } else {
                current.password = newPassword;
                saveUsers(users.map((user) => user.id === current.id ? current : user));
            }
            event.target.reset();
            showSaveSuccess("Password updated.");
        } catch (error) {
            alert(error.message);
        }
    });

    document.getElementById("userSearch").addEventListener("input", renderUsersTable);

    await hydrateFromBackend();
    loading?.remove();
    document.body.classList.remove('profile-pending');

    const current = verifiedUser || (unavailable && ApiClient?.token() ? findCurrentFullUser() : null);

    if (!current) {
        showLoggedOut();
        return;
    }

    if (current.status === "Blocked") {
        localStorage.removeItem(currentUserKey);
        alert("This email and phone number are blocked. Please contact the admin.");
        showLoggedOut();
        return;
    }

    document.getElementById("loggedOutState").style.display = "none";
    document.getElementById("heroName").textContent = current.name || current.fullName || current.email;
    document.getElementById("heroAvatar").textContent = (current.name || current.fullName || "U").trim().charAt(0).toLocaleUpperCase();
    if (current.role === "admin") document.getElementById("pageSubtitle").innerText = "Review users, control profile data, and block spam or fake activity.";

    renderUserProfile(current);
    document.getElementById("userProfile").classList.add("active");

    if (current.role === "admin") {
        document.getElementById("adminProfile").classList.add("active");
        selectedUserId = getUsers().find((user) => user.role !== "admin")?.id || current.id;
        refreshAdmin();
    }
});
