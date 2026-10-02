(() => {
  const labelSelector = ".kL3bhb .JMX7ge .gpQ66b.ouBNcf";
  const pendingKey = "icsHelper.pendingTimezoneSwitch";
  const switchTexts = ["Zeitzone wechseln", "Zeitzonen wechseln", "Switch time zones", "Swap time zones"];
  let busy = false;
  let lastLabels = [];

  function updateToolbar() {
    if (/\/r\/settings(?:\/|$)/.test(location.pathname)) {
      return;
    }
    const toolbar = document.querySelector(".uW9umb .DmDTHe");
    if (!toolbar) {
      return;
    }

    const firstLabel = document.querySelector(labelSelector);
    if (firstLabel) {
      // The secondary zone is rendered first; the primary zone is nearest the grid.
      lastLabels = [...firstLabel.parentElement.querySelectorAll(".gpQ66b.ouBNcf")]
        .map((label) => label.textContent.trim()).reverse();
    }

    let button = toolbar.querySelector(".ics-helper-timezone-button");
    if (!button) {
      button = document.createElement("button");
      button.type = "button";
      button.className = "ics-helper-timezone-button";
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopImmediatePropagation();
        switchTimezone();
      });
      toolbar.prepend(button);
    }

    const text = `Zeitzone: ${lastLabels[0] || "–"}`;
    const tooltip = lastLabels[1]
      ? `Wechseln zu Zeitzone ${lastLabels[1]}`
      : "Zum Wechseln zwei Zeitzonen in der Tages- oder Wochenansicht anzeigen";
    // Avoid triggering an endless MutationObserver loop with identical text.
    if (button.textContent !== text) {
      button.textContent = text;
    }
    button.title = tooltip;
    button.setAttribute("aria-label", `${text}. ${tooltip}`);
    button.disabled = busy || lastLabels.length !== 2;
  }

  function switchTimezone() {
    if (busy || lastLabels.length !== 2) {
      return;
    }

    try {
      const settingsUrl = new URL(location.href);
      settingsUrl.pathname = settingsUrl.pathname.replace(/\/r(?:\/.*)?$/, "/r/settings");
      if (!settingsUrl.pathname.endsWith("/r/settings")) {
        throw new Error("Die Kalender-Einstellungen konnten nicht ermittelt werden.");
      }
      settingsUrl.search = "";
      settingsUrl.hash = "";
      sessionStorage.setItem(pendingKey, JSON.stringify({
        name: lastLabels[1],
        returnUrl: location.href,
        createdAt: Date.now()
      }));
      busy = true;
      updateToolbar();
      location.assign(settingsUrl.href);
    } catch (error) {
      busy = false;
      updateToolbar();
      showMessage(error.message);
    }
  }

  function visible(element) {
    return element.getClientRects().length > 0 && !element.disabled && element.getAttribute("aria-disabled") !== "true";
  }

  async function waitFor(find, message) {
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      const result = find();
      if (result) {
        return result;
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    throw new Error(message);
  }

  function settingValues(container) {
    return [...container.querySelectorAll("input, select, [role='combobox']")]
      .map((element) => element.matches("input, select")
        ? element.value
        : element.querySelector("[jsname='Fb0Bif']")?.textContent || element.textContent)
      .join("\n");
  }

  async function completeSwitch() {
    if (!/\/r\/settings(?:\/|$)/.test(location.pathname)) {
      return;
    }

    let pending;
    try {
      pending = JSON.parse(sessionStorage.getItem(pendingKey) || "null");
      if (!pending) {
        return;
      }
      // Consume before clicking so a reload cannot accidentally swap twice.
      sessionStorage.removeItem(pendingKey);
      const returnUrl = new URL(pending.returnUrl);
      const accountPath = location.pathname.split("/r/")[0];
      if (Date.now() - pending.createdAt > 60000 || returnUrl.origin !== location.origin ||
          !returnUrl.pathname.startsWith(`${accountPath}/r/`) || returnUrl.pathname.includes("/settings")) {
        return;
      }

      busy = true;
      showMessage(`${pending.name} wird als primäre Zeitzone aktiviert…`, true);
      const button = await waitFor(() => [...document.querySelectorAll("button, [role='button']")]
        .find((candidate) => visible(candidate) && switchTexts.some((text) =>
          `${candidate.getAttribute("aria-label") || ""} ${candidate.textContent || ""}`.includes(text))),
      "Der Button zum Wechseln der Zeitzonen wurde nicht gefunden.");

      const card = button.closest("[data-cardid], .MDfQ7") || button.parentElement;
      const before = settingValues(card);
      if (!before) {
        throw new Error("Die Zeitzonen-Einstellungen konnten nicht gelesen werden.");
      }
      button.click();
      await waitFor(() => {
        const currentCard = card.isConnected ? card : document.querySelector(`[data-cardid='${card.dataset.cardid}']`);
        return currentCard && settingValues(currentCard) !== before;
      }, "Der Zeitzonenwechsel konnte nicht bestätigt werden. Bitte die Einstellungen prüfen.");
      // Calendar saves settings automatically; allow the save to finish before navigating.
      await new Promise((resolve) => setTimeout(resolve, 1500));
      location.assign(returnUrl.href);
    } catch (error) {
      showMessage(error.message || "Die Zeitzone konnte nicht aktiviert werden.");
    } finally {
      busy = false;
    }
  }

  function showMessage(text, persistent = false) {
    document.querySelector("#ics-helper-timezone-status")?.remove();
    const message = document.createElement("div");
    message.id = "ics-helper-timezone-status";
    message.setAttribute("role", "status");
    message.textContent = text;
    document.body.append(message);
    if (!persistent) {
      setTimeout(() => message.remove(), 8000);
    }
  }

  function initializePage() {
    updateToolbar();
    new MutationObserver(updateToolbar).observe(document.body, { childList: true, subtree: true, characterData: true });
    completeSwitch();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initializePage, { once: true });
  } else {
    initializePage();
  }
})();
