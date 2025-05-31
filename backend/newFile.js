window.updateButtonState = () => {
	const button = document.getElementById("connectButton");
	const buttonText = document.getElementById("connectButtonText");

	if (!button) return;

	if (
		peerConnection &&
		(peerConnection.connectionState === "connecting" ||
			peerConnection.connectionState === "new")
	) {
		button.disabled = true;
		if (buttonText) buttonText.textContent = "Conectando...";

		// Update status
		const statusText = document.getElementById("statusText");
		if (statusText) statusText.textContent = "Conectando...";
	} else if (peerConnection && peerConnection.connectionState === "connected") {
		button.disabled = false;
		button.classList.add("connected");
		if (buttonText) buttonText.textContent = "Desconectar";

		// Update status
		const statusText = document.getElementById("statusText");
		const statusDot = document.querySelector(".status-dot");
		if (statusText) statusText.textContent = "Conectado";
		if (statusDot) statusDot.classList.add("connected");
	} else {
		button.disabled = false;
		button.classList.remove("connected");
		if (buttonText) buttonText.textContent = "Conectar";

		// Update status
		const statusText = document.getElementById("statusText");
		const statusDot = document.querySelector(".status-dot");
		if (statusText) statusText.textContent = "Desconectado";
		if (statusDot) statusDot.classList.remove("connected");
	}
};
// Wait for the original script to load, then override
setTimeout(() => {
	if (window.updateButtonState) {
		console.log("[Override] Button state function overridden");
	}
}, 100);
script >
;
