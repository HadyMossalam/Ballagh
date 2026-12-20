const button = document.getElementById('gps-test');
const result = document.getElementById('gps-result');
button.addEventListener('click', async () => {
    if (!window.BallaghGpsDiagnostics) return;
    button.disabled = true;
    result.textContent = window.BallaghGeo.loading;
    try {
        await window.BallaghGeo.find();
    } catch {
        // The shared service retains the exact provider error for this screen.
    } finally {
        result.textContent = JSON.stringify(window.BallaghGpsDiagnostics(), null, 2);
        button.disabled = false;
    }
});
