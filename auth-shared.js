const AuthSession = (() => {
    const usersKey = "siteUsers";
    const currentUserKey = "currentUser";
    const blockedContactsKey = "blockedContacts";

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

    function getCurrentUser() {
        const sessionUser = JSON.parse(localStorage.getItem(currentUserKey) || "null");
        if (!sessionUser) return null;

        const fullUser = getUsers().find((user) => user.id === sessionUser.id) || sessionUser;
        if (!fullUser) {
            localStorage.removeItem(currentUserKey);
            return null;
        }

        const blocked = read(blockedContactsKey).some((contact) => {
            return contact.email === fullUser.email.toLowerCase() || contact.phone === fullUser.phone;
        });

        if (fullUser.status === "Blocked" || blocked) {
            localStorage.removeItem(currentUserKey);
            alert("This email and phone number are blocked. Please contact the admin.");
            window.location.href = "auth.html";
            return null;
        }

        const freshSession = {
            id: fullUser.id,
            name: fullUser.name,
            email: fullUser.email,
            phone: fullUser.phone,
            role: fullUser.role,
            status: fullUser.status
        };
        localStorage.setItem(currentUserKey, JSON.stringify(freshSession));
        return freshSession;
    }

    function logout() {
        if (typeof ApiClient !== "undefined" && window.location.protocol !== "file:" && ApiClient.token()) {
            ApiClient.logout().finally(() => {
                window.location.href = "auth.html";
            });
            return;
        }

        localStorage.removeItem(currentUserKey);
        localStorage.removeItem("authToken");
        window.location.href = "auth.html";
    }

    function updateNavbar(user) {
        const authNav = document.getElementById("authNav");
        if (!authNav) return;

        const existingLogoutBtn = document.getElementById("logoutBtn");
        if (existingLogoutBtn) {
            existingLogoutBtn.addEventListener("click", logout);
            return;
        }

        if (!user) {
            authNav.innerHTML = `<a href="auth.html"><button class="btn-outline" type="button">Login</button></a>`;
            return;
        }

        authNav.innerHTML = `
            <a href="Profile.html" class="session-link">Hi, ${user.name}</a>
            <button class="btn-outline" type="button" id="sharedLogoutBtn">Logout</button>
        `;

        document.getElementById("sharedLogoutBtn").addEventListener("click", logout);
    }

    function requireLogin(user) {
        if (document.body.dataset.authRequired === "true" && !user) {
            alert(window.BallaghPreferences?.t("Please login first.") || "Please login first.");
            const report = location.pathname.endsWith('/report.html') && new URLSearchParams(location.search).get('from') === 'explore';
            window.location.href = report
                ? 'auth.html?' + new URLSearchParams({report: location.search})
                : 'auth.html';
        }
    }

    document.addEventListener("DOMContentLoaded", () => {
        const user = getCurrentUser();
        updateNavbar(user);
        requireLogin(user);
    });

    return {
        getCurrentUser,
        getUsers,
        logout
    };
})();
