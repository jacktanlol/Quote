// Primary public API (no key required, open CORS, 1,400+ quotes).
const QUOTES_API_URL = "https://dummyjson.com/quotes?limit=0";
const API_TIMEOUT_MS = 6000;
const SEEN_STORAGE_KEY = "quote_gen_seen_v1";

// Offline backup used if both the public API and local quote.json are unavailable.
const FALLBACK_QUOTES = [
    { quote: "The only way to do great work is to love what you do.", author: "Steve Jobs" },
    { quote: "Imagination is more important than knowledge.", author: "Albert Einstein" },
    { quote: "Do what you can, with what you have, where you are.", author: "Theodore Roosevelt" },
    { quote: "The unexamined life is not worth living.", author: "Socrates" },
    { quote: "I think, therefore I am.", author: "René Descartes" },
    { quote: "To be yourself in a world that is constantly trying to make you something else is the greatest accomplishment.", author: "Ralph Waldo Emerson" },
    { quote: "Not all those who wander are lost.", author: "J. R. R. Tolkien" },
    { quote: "The journey of a thousand miles begins with one step.", author: "Lao Tzu" },
    { quote: "In the midst of winter, I found there was, within me, an invincible summer.", author: "Albert Camus" },
    { quote: "We can only see a short distance ahead, but we can see plenty there that needs to be done.", author: "Alan Turing" },
    { quote: "Programs must be written for people to read, and only incidentally for machines to execute.", author: "Harold Abelson" },
    { quote: "Nothing in life is to be feared, it is only to be understood.", author: "Marie Curie" },
    { quote: "I am not afraid of storms, for I am learning how to sail my ship.", author: "Louisa May Alcott" },
    { quote: "Happiness depends upon ourselves.", author: "Aristotle" },
    { quote: "He who has a why to live can bear almost any how.", author: "Friedrich Nietzsche" },
    { quote: "Hope is the thing with feathers that perches in the soul.", author: "Emily Dickinson" },
    { quote: "You miss 100% of the shots you don't take.", author: "Wayne Gretzky" },
    { quote: "Act as if what you do makes a difference. It does.", author: "William James" },
    { quote: "The best way out is always through.", author: "Robert Frost" },
    { quote: "Little by little, one travels far.", author: "J. R. R. Tolkien" },
    { quote: "Turn your wounds into wisdom.", author: "Oprah Winfrey" },
    { quote: "Whether you think you can, or you think you can't—you're right.", author: "Henry Ford" },
    { quote: "The secret of getting ahead is getting started.", author: "Mark Twain" },
    { quote: "Stay hungry, stay foolish.", author: "Stewart Brand" }
];

const quoteContentEl = document.getElementById("quote-content");
const quoteTextEl = document.getElementById("quote-text");
const quoteAuthorEl = document.getElementById("quote-author");
const sourceStatusEl = document.getElementById("source-status");
const newQuoteBtn = document.getElementById("new-quote-btn");
const copyQuoteBtn = document.getElementById("copy-quote-btn");

let quotes = [];
let unseenDeck = [];
let seenKeys = new Set();
let lastKey = null;
let currentQuote = null;
let copyTimeoutId = null;
let transitionTimeoutId = null;
let isReady = false;

function normalizeText(text) {
    return String(text).trim().replace(/\s+/g, " ").toLowerCase();
}

function getQuoteKey(entry, sourcePrefix) {
    if (entry.id !== undefined && entry.id !== null) {
        return `${sourcePrefix}:${entry.id}`;
    }
    return `${sourcePrefix}:${normalizeText(entry.quote)}`;
}

function sanitizeAndDedupe(rawQuotes, sourcePrefix) {
    const uniqueText = new Set();
    const cleaned = [];

    for (const entry of rawQuotes) {
        if (!entry || typeof entry.quote !== "string") continue;
        const quote = entry.quote.trim();
        const author = typeof entry.author === "string" && entry.author.trim()
            ? entry.author.trim()
            : "Unknown";
        const normalized = normalizeText(quote);

        if (!quote || uniqueText.has(normalized)) continue;
        uniqueText.add(normalized);

        cleaned.push({
            key: getQuoteKey(entry, sourcePrefix),
            quote,
            author
        });
    }

    return cleaned;
}

function loadSeenKeys() {
    try {
        const stored = localStorage.getItem(SEEN_STORAGE_KEY);
        if (!stored) return new Set();
        const parsed = JSON.parse(stored);
        return Array.isArray(parsed) ? new Set(parsed) : new Set();
    } catch {
        return new Set();
    }
}

function saveSeenKeys() {
    try {
        localStorage.setItem(SEEN_STORAGE_KEY, JSON.stringify([...seenKeys]));
    } catch {
        // Ignore storage quota or privacy-mode errors.
    }
}

function shuffleArray(items, avoidLastKey = null) {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    const endIndex = copy.length - 1;
    if (copy.length > 1 && avoidLastKey && copy[endIndex].key === avoidLastKey) {
        const swapWith = Math.floor(Math.random() * endIndex);
        [copy[endIndex], copy[swapWith]] = [copy[swapWith], copy[endIndex]];
    }
    return copy;
}

function syncSeenStateWithPool() {
    const validKeys = new Set(quotes.map((q) => q.key));
    const stored = loadSeenKeys();
    seenKeys = new Set([...stored].filter((key) => validKeys.has(key)));

    const unseen = quotes.filter((q) => !seenKeys.has(q.key));
    if (unseen.length === 0 && quotes.length > 0) {
        seenKeys.clear();
        saveSeenKeys();
        unseenDeck = shuffleArray(quotes);
    } else {
        unseenDeck = shuffleArray(unseen);
    }
}

function getNextQuote() {
    if (quotes.length === 0) return null;

    if (unseenDeck.length === 0) {
        seenKeys.clear();
        unseenDeck = shuffleArray(quotes, lastKey);
    }

    const item = unseenDeck.pop();
    lastKey = item.key;
    seenKeys.add(item.key);
    saveSeenKeys();

    return item;
}

function renderQuote(item, animate = true) {
    if (!item) return;

    const applyText = () => {
        transitionTimeoutId = null;
        currentQuote = item;
        quoteTextEl.textContent = item.quote;
        quoteAuthorEl.textContent = item.author;
        quoteContentEl.classList.remove("is-changing");
    };

    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!animate || prefersReducedMotion) {
        applyText();
        return;
    }

    if (transitionTimeoutId) window.clearTimeout(transitionTimeoutId);
    quoteContentEl.classList.add("is-changing");
    transitionTimeoutId = window.setTimeout(applyText, 180);
}

function showNewQuote(animate = true) {
    if (!isReady) return;
    const item = getNextQuote();
    renderQuote(item, animate);
}

async function copyCurrentQuote() {
    if (!currentQuote) return;
    const formatted = `"${currentQuote.quote}" — ${currentQuote.author}`;

    try {
        await navigator.clipboard.writeText(formatted);
    } catch {
        const temp = document.createElement("textarea");
        temp.value = formatted;
        temp.setAttribute("readonly", "");
        temp.style.position = "fixed";
        temp.style.opacity = "0";
        document.body.appendChild(temp);
        temp.select();
        document.execCommand("copy");
        document.body.removeChild(temp);
    }

    copyQuoteBtn.textContent = "Copied!";
    if (copyTimeoutId) window.clearTimeout(copyTimeoutId);
    copyTimeoutId = window.setTimeout(() => {
        copyQuoteBtn.textContent = "Copy";
    }, 1500);
}

async function fetchJsonWithTimeout(url, timeoutMs) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }
        return await response.json();
    } finally {
        window.clearTimeout(timer);
    }
}

async function loadFromPublicApi() {
    const data = await fetchJsonWithTimeout(QUOTES_API_URL, API_TIMEOUT_MS);
    if (!data || !Array.isArray(data.quotes)) {
        throw new Error("Unexpected API response shape");
    }
    const cleaned = sanitizeAndDedupe(data.quotes, "dj");
    if (cleaned.length === 0) {
        throw new Error("API returned no valid quotes");
    }
    return {
        quotes: cleaned,
        label: `Source: DummyJSON API (${cleaned.length.toLocaleString()} unique quotes)`
    };
}

async function loadFromLocalJson() {
    const data = await fetchJsonWithTimeout("quote.json", 3000);
    if (!Array.isArray(data)) {
        throw new Error("Unexpected local JSON shape");
    }
    const cleaned = sanitizeAndDedupe(data, "local");
    if (cleaned.length === 0) {
        throw new Error("Local JSON contained no valid quotes");
    }
    return {
        quotes: cleaned,
        label: `Offline backup: quote.json (${cleaned.length.toLocaleString()} quotes)`
    };
}

async function loadQuotes() {
    let result = null;

    try {
        result = await loadFromPublicApi();
    } catch {
        try {
            result = await loadFromLocalJson();
        } catch {
            const cleaned = sanitizeAndDedupe(FALLBACK_QUOTES, "local");
            result = {
                quotes: cleaned,
                label: `Offline backup (${cleaned.length.toLocaleString()} quotes)`
            };
        }
    }

    quotes = result.quotes;
    sourceStatusEl.textContent = result.label;
    syncSeenStateWithPool();

    isReady = true;
    newQuoteBtn.disabled = false;
    showNewQuote(false);
}

newQuoteBtn.addEventListener("click", () => showNewQuote(true));
copyQuoteBtn.addEventListener("click", copyCurrentQuote);

document.addEventListener("keydown", (event) => {
    if (event.code === "Space" && event.target === document.body) {
        event.preventDefault();
        showNewQuote(true);
    }
});

loadQuotes();
