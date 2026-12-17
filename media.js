(() => {
    const allowed = /^(?:image\/(?:jpeg|png|webp|gif|avif|heic|heif)|video\/(?:mp4|webm|quicktime|ogg|3gpp))$/i;
    const maxBytes = 4 * 1024 * 1024;
    const invalid = () => new Error('Choose a supported image or video under 4 MB.');

    async function prepare(file) {
        if (!allowed.test(file.type) || !file.size) throw invalid();
        if (file.size <= maxBytes) return file;
        if (!file.type.startsWith('image/')) throw invalid();
        const url = URL.createObjectURL(file);
        const image = new Image();
        image.src = url;
        try {
            await image.decode();
            const ratio = Math.min(1, 2048 / Math.max(image.naturalWidth, image.naturalHeight));
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
            canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
            const context = canvas.getContext('2d');
            context.fillStyle = '#fff';
            context.fillRect(0, 0, canvas.width, canvas.height);
            context.drawImage(image, 0, 0, canvas.width, canvas.height);
            for (const quality of [.84, .68, .48]) {
                const resized = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
                if (resized && resized.size <= maxBytes) {
                    return new File([resized], file.name.replace(/\.[^.]+$/, '') + '.jpg', {type: 'image/jpeg'});
                }
            }
        } catch {
            throw invalid();
        } finally {
            URL.revokeObjectURL(url);
        }
        throw invalid();
    }

    async function capture() {
        const camera = window.BallaghPlatform?.plugins.Camera;
        if (!camera) throw new Error('Camera is unavailable. Choose a file instead.');
        const photo = await camera.takePhoto({quality: 84, targetWidth: 1800, targetHeight: 1800, saveToGallery: false});
        const url = photo.webPath || window.Capacitor.convertFileSrc(photo.uri);
        const response = await fetch(url);
        if (!response.ok) throw new Error('Could not read selected media.');
        const blob = await response.blob();
        return new File([blob], 'ballagh-photo.jpg', {type: 'image/jpeg'});
    }

    function encode(attachment) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = () => reject(new Error('Could not read selected media.'));
            reader.readAsDataURL(attachment);
        });
    }

    window.BallaghMedia = {prepare, capture, encode};
})();
