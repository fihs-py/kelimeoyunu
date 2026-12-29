
const inputBox = document.getElementById("inp");
const result = document.getElementById("res");
const scoreDisplay = document.getElementById("score");
const scoreGainDisplay = document.getElementById("score-gain");

const usedWords = new Set();
let previousWord = null;
let isProcessing = false;
let score = 0;
let scoreAnimationFrame = null;

const normalize = w =>
    w.trim().toLocaleLowerCase("tr-TR");

// Check whether a word is valid
function isValidWord(word) {
    const normalized = normalize(word);
    return /^[a-zçğıöşü]+$/.test(normalized) && normalized.length >= 3;
}

function apiErrorMessage(code) {
    const messages = {
        acronym: "Kısaltmalar oyunda kullanılamaz.",
        blocked_word: "Bu kelime oyunda kullanılamaz.",
        invalid_word: "Sözlükte bulunan, en az 3 harfli bir kelime gir.",
        not_in_vocabulary: "Bu kelime oyun sözlüğünde bulunamadı.",
        no_suggestions: "Bu kelime için benzer bir öneri bulamadım.",
        rate_limited: "Çok hızlı istek gönderildi. Lütfen biraz bekle."
    };

    return messages[code] || "Hata!";
}

function showWordError(word, message) {
    const displayedWord = word.length > 80
        ? `${word.slice(0, 77)}...`
        : word;
    result.textContent = `"${displayedWord}": ${message}`;
    animateResultChange();
}

function animateResultChange() {
    result.classList.remove("result-change");
    void result.offsetWidth;
    result.classList.add("result-change");
}

async function getApiBaseUrl() {
    const configUrl = new URL("api-url.json", document.baseURI);
    configUrl.searchParams.set("v", String(Date.now()));
    const response = await fetch(configUrl, { cache: "no-store" });

    if (!response.ok) {
        throw Error("API adresi alınamadı. Lütfen biraz bekleyip tekrar dene.");
    }

    const config = await response.json();
    if (typeof config.apiUrl !== "string" || !config.apiUrl.trim()) {
        throw Error("API adresi henüz ayarlanmamış.");
    }

    const apiUrl = new URL(config.apiUrl);
    if (apiUrl.protocol !== "https:" || apiUrl.username || apiUrl.password) {
        throw Error("API adresi güvenli bir HTTPS adresi olmalı.");
    }

    return apiUrl.origin;
}

async function requestJson(path, fallbackMessage) {
    const apiBaseUrl = await getApiBaseUrl();
    const response = await fetch(`${apiBaseUrl}${path}`);
    const data = await response.json();

    if (!response.ok) {
        throw Error(
            data.error
                ? apiErrorMessage(data.error)
                : fallbackMessage
        );
    }

    return data;
}

// Get similar words
async function similarWord(word) {
    return requestJson(
        `/similar?word=${encodeURIComponent(word)}`,
        "Server error"
    );
}

// Calculate similarity
async function getSimilarity(a, b) {
    const data = await requestJson(
        `/similarity?word1=${encodeURIComponent(a)}&word2=${encodeURIComponent(b)}`,
        "Similarity error"
    );
    const raw = data.similarity;

    if (raw === null || raw === undefined) return null;

    return Math.min(
        100,
        Math.max(0, Math.round(raw * 220))
    );
}

function pointsForSimilarity(similarity) {
    if (similarity > 90) return 5;
    if (similarity >= 80) return 4;
    if (similarity >= 70) return 3;
    if (similarity >= 60) return 1;
    return 0;
}

function updateScoreDisplay(pointsEarned) {
    if (scoreAnimationFrame !== null) {
        cancelAnimationFrame(scoreAnimationFrame);
        scoreAnimationFrame = null;
    }

    const targetScore = score;
    if (
        pointsEarned <= 0 ||
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
        scoreDisplay.textContent = String(targetScore);
        scoreGainDisplay.textContent = "";
        scoreDisplay.classList.remove("score-pop");
        scoreGainDisplay.classList.remove("score-gain-active");
        return;
    }

    const startScore = Number(scoreDisplay.textContent) || 0;
    const startTime = performance.now();
    const duration = 600;

    function animateScore(currentTime) {
        const progress = Math.min((currentTime - startTime) / duration, 1);
        const easedProgress = 1 - Math.pow(1 - progress, 3);
        const displayedScore = Math.round(
            startScore + (targetScore - startScore) * easedProgress
        );
        scoreDisplay.textContent = String(displayedScore);

        if (progress < 1) {
            scoreAnimationFrame = requestAnimationFrame(animateScore);
        } else {
            scoreAnimationFrame = null;
            scoreDisplay.textContent = String(targetScore);
        }
    }

    scoreAnimationFrame = requestAnimationFrame(animateScore);

    scoreDisplay.classList.remove("score-pop");
    void scoreDisplay.offsetWidth;
    scoreDisplay.classList.add("score-pop");

    scoreGainDisplay.textContent = `+${pointsEarned}`;
    scoreGainDisplay.classList.remove("score-gain-active");
    void scoreGainDisplay.offsetWidth;
    scoreGainDisplay.classList.add("score-gain-active");
}

function showComputerAnswer(word) {
    const link = document.createElement("a");
    link.id = "computer-word";
    link.href = `https://sozluk.gov.tr/?ara=${encodeURIComponent(word)}`;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = word;
    link.setAttribute("aria-label", `${word} kelimesini TDK'de ara`);
    result.replaceChildren(link);
    animateResultChange();
}

// Main game function
async function whenClick() {
    if (isProcessing) return;

    const input = inputBox.value.trim();
    const key = normalize(input);

    if (!input) return;

    if (!isValidWord(input)) {
        showWordError(input, "Geçerli, en az 3 harfli bir kelime gir.");
        return;
    }

    if (usedWords.has(key)) {
        showWordError(input, "Bu kelime zaten kullanıldı!");
        return;
    }

    isProcessing = true;

    try {
        // Validate the player's word before calculating its score.
        const data = await similarWord(input);
        if (data.error) {
            showWordError(input, apiErrorMessage(data.error));
            return;
        }

        // Calculate similarity with previous word
        const similarity = previousWord
            ? await getSimilarity(previousWord, input)
            : null;

        if (previousWord && similarity === null) {
            showWordError(input, "Kelime sözlükte bulunamadı!");
            return;
        }

        // Filter unavailable or invalid words
        const available = (data.all || []).filter(w =>
            isValidWord(w) &&
            !usedWords.has(normalize(w)) &&
            normalize(w) !== key
        );

        if (!available.length) {
            showWordError(input, "Bu kelime için yeni öneri kalmadı!");
            return;
        }

        const commonWords = new Set((data.common || []).map(normalize));
        const candidateGroups = [
            available.filter(word => commonWords.has(normalize(word))),
            available.filter(word => !commonWords.has(normalize(word)))
        ];
        const preferredGroup = Math.random() < 0.5 ? 0 : 1;
        const answerPool = candidateGroups[preferredGroup].length
            ? candidateGroups[preferredGroup]
            : candidateGroups[1 - preferredGroup];
        const answer = answerPool[
            Math.floor(Math.random() * answerPool.length)
        ];

        // Save used words
        usedWords.add(key);
        usedWords.add(normalize(answer));

        previousWord = answer;

        const pointsEarned = similarity === null
            ? 0
            : pointsForSimilarity(similarity);
        score += pointsEarned;
        updateScoreDisplay(pointsEarned);
        showComputerAnswer(answer);

        inputBox.value = "";

    } catch (e) {
        showWordError(input, `Hata: ${e.message}`);
        console.error(e);

    } finally {
        isProcessing = false;
    }
}

// Enter key
inputBox.addEventListener("keydown", e => {
    if (e.key === "Enter") {
        e.preventDefault();
        whenClick();
    }
});
