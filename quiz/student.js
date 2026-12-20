"use strict";

const quizTimerGlyph = '<svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="10" cy="11" r="6"/><path d="M8 2.5h4M10 8v3l2 1"/></svg>';
let quizTickId = 0;
let quizDeadlineId = 0;

function clearQuizTimer() {
    clearInterval(quizTickId);
    clearTimeout(quizDeadlineId);
    quizTickId = 0;
    quizDeadlineId = 0;
}
function clearQuizMath(content) {
    if (!content || !window.MathJax?.typesetClear) return;
    try { window.MathJax.typesetClear([content]); } catch {}
}
function openQuizPage() {
    document.getElementById("quizPage").classList.add("active");
    document.body.style.overflow = "hidden";
}
function closeQuizPage() {
    clearQuizTimer();
    const page = document.getElementById("quizPage");
    page.classList.remove("active");
    document.body.style.overflow = "auto";
    quizActive = null;
    const content = document.getElementById("quizPageContent");
    clearQuizMath(content);
    content.replaceChildren();
}
function startQuiz(quizId) {
    const quizData = quizCache[quizId];
    if (!quizData || !Array.isArray(quizData.questions)) { showToast("В этом квизе пока нет вопросов", "error"); return; }
    const state = LPQuiz.start(quizData, shuffleArray);
    if (!state.totalUnique) { showToast("В этом квизе пока нет вопросов", "error"); return; }
    quizActive = state;
    document.getElementById("quizPageTitle").textContent = quizData.title || "Квиз";
    openQuizPage();
    renderCurrentQuizQuestion();
}
function quizProgress(state, index) {
    const done = state.questions.filter(q => q.done).length;
    const questions = state.questions.map((q, i) => {
        const className = "quiz-step" + (q.done ? " done" : q.everWrong ? " review" : "") + (i === index ? " current" : "");
        const info = "Вопрос " + (i + 1) + (q.done ? ", решён" : q.everWrong ? ", на повторении" : "") + (i === index ? ", текущий" : "");
        return '<span class="' + className + '" aria-label="' + info + '">' + (i + 1) + "</span>";
    }).join("");
    const currentReview = state.questions[index]?.everWrong && !state.questions[index].done ? index : -1;
    const review = currentReview >= 0 ? currentReview : state.questions.findIndex(q => q.everWrong && !q.done);
    const correct = review >= 0 ? state.questions[review].correct : 0;
    const reviewTitle = review < 0 ? "Ошибки вернутся" : "Вопрос " + (review + 1) + " на повторении";
    const reviewText = review < 0 ?
        "Если ошибёшься, вопрос вернётся позже. Чтобы закрепить ответ, нужно верно ответить на него два раза подряд." :
        "Правильных ответов подряд: " + correct + " из 2. При новой ошибке или истечении времени счёт начнётся заново.";
    return '<section class="quiz-side-card"><span class="quiz-eyebrow">Прогресс</span><h3>Вопросы квиза</h3>' +
        '<div class="quiz-step-list">' + questions + '</div><div class="quiz-metric"><span>Решено</span><strong>' +
        done + " из " + state.totalUnique + '</strong></div><div class="quiz-metric"><span>Верно с первого раза</span><strong>' +
        state.correctFirstTry + " из " + state.totalUnique + '</strong></div></section><section class="quiz-side-card quiz-review">' +
        '<span class="quiz-eyebrow">Работа над ошибками</span><h3>' + reviewTitle + '</h3><p>' + reviewText +
        '</p><div class="quiz-review-tokens" aria-hidden="true">' +
        [1,2].map(n => correct >= n ? '<span class="done">✓</span>' : '<span>' + n + '</span>').join("") + "</div></section>";
}

function renderCurrentQuizQuestion() {
    clearQuizTimer();
    const state = quizActive;
    if (!state) return;
    if (!state.queue.length) { renderQuizComplete(); return; }
    const qIdx = state.queue[0];
    const q = state.questions[qIdx];
    const content = document.getElementById("quizPageContent");
    clearQuizMath(content);
    const badge = q.everWrong ? 'Повторение ' + (q.correct + 1) + ' из 2' : 'Вопрос ' + (qIdx + 1) + ' из ' + state.totalUnique;
    let imageUrl = LPQuiz.imageUrl(q.imageUrl);
    if (imageUrl) {
        const address = new URL(imageUrl);
        if (address.origin === location.origin && /^\/quiz\/diagrams\/(?:solid|similarity)-[0-9]{2}\.svg$/.test(address.pathname)) {
            address.searchParams.set("v", "geogebra-2");
            imageUrl = address.href;
        }
    }
    const intro = state.quizData.topic ? "Квизы · " + state.quizData.topic : "Квизы · Тренировка";
    content.innerHTML = '<div class="quiz-run"><p class="quiz-intro">' + escapeHtml(intro) + '</p><div class="quiz-layout">' +
        '<section class="quiz-panel" aria-label="Вопрос квиза"><div class="quiz-top"><span class="quiz-badge">' + badge + '</span>' +
        '<span class="quiz-clock" id="quizClock" role="timer" aria-label="Оставшееся время">' + quizTimerGlyph + '<span id="quizClockValue">00:35</span></span></div>' +
        '<div class="quiz-countdown" aria-hidden="true"><span id="quizCountdown"></span></div>' +
        '<div class="quiz-prompt' + (imageUrl ? ' has-image' : '') + '"><h3 id="quizPrompt" tabindex="-1">' + escapeHtml(q.question) + '</h3>' +
        (imageUrl ? '<figure><img id="quizFigure" src="' + escapeHtml(imageUrl) +
        '" alt="Иллюстрация к заданию" referrerpolicy="no-referrer"><span class="quiz-image-note" id="quizImageNote" hidden>Рисунок не загрузился.</span></figure>' : "") +
        '</div><div class="quiz-options" id="quizOptions">' + q.options.map((opt, i) =>
            '<button type="button" class="quiz-option" data-choice="' + i + '"><span class="quiz-option-label" aria-hidden="true">' +
            ["A","B","C","D"][i] + '</span><span class="quiz-option-value">' + escapeHtml(opt) +
            '</span><span class="quiz-option-symbol" aria-hidden="true"></span></button>').join("") + '</div>' +
        '<div id="quizFeedback" aria-live="polite"></div><div class="quiz-actions"><span class="quiz-keyboard-hint">Клавиши 1–4 выбирают ответ</span>' +
        '<button type="button" id="quizNext" class="btn quiz-next" hidden>Дальше →</button></div></section>' +
        '<aside id="quizSidebar" class="quiz-sidebar" aria-label="Прогресс квиза">' + quizProgress(state, qIdx) + '</aside></div></div>';

    const figure = content.querySelector("#quizFigure");
    if (figure) {
        const flag = () => { figure.hidden = true; content.querySelector("#quizImageNote").hidden = false; };
        figure.addEventListener("error", flag, {once:true});
        if (figure.complete && figure.naturalWidth === 0) flag();
    }
    const appearance = LPQuiz.open(state, performance.now());
    for (const button of content.querySelectorAll(".quiz-option")) {
        button.addEventListener("click", () => submitQuizAnswer(state, appearance, Number(button.dataset.choice)));
    }
    content.querySelector("#quizNext").addEventListener("click", () => {
        if (quizActive === state && state.appearance === appearance && appearance.answered) renderCurrentQuizQuestion();
    });
    document.getElementById("quizPage").scrollTop = 0;
    content.querySelector("#quizPrompt").focus({preventScroll:true});
    renderMathInElement(content);

    const tick = () => {
        if (quizActive !== state || state.appearance !== appearance || appearance.answered) return;
        const remaining = Math.max(0, appearance.deadline - performance.now());
        const seconds = Math.ceil(remaining / 1000);
        content.querySelector("#quizClockValue").textContent = "00:" + String(seconds).padStart(2, "0");
        content.querySelector("#quizClock").classList.toggle("late", seconds <= 8);
        content.querySelector("#quizCountdown").style.width = (remaining / LPQuiz.QUESTION_MS * 100) + "%";
        if (!remaining) submitQuizAnswer(state, appearance, null);
    };
    quizTickId = setInterval(tick, 120);
    const atDeadline = () => {
        tick();
        if (quizActive !== state || state.appearance !== appearance || appearance.answered) return;
        // A browser may run a setTimeout callback slightly before its requested deadline.
        quizDeadlineId = setTimeout(atDeadline, Math.max(1, Math.ceil(appearance.deadline - performance.now())));
    };
    quizDeadlineId = setTimeout(atDeadline, LPQuiz.QUESTION_MS);
}

function submitQuizAnswer(state, appearance, choice) {
    if (quizActive !== state) return;
    const result = LPQuiz.submit(state, appearance, choice, performance.now());
    if (!result) return;
    clearQuizTimer();
    const {q, right, timedOut} = result;
    const content = document.getElementById("quizPageContent");
    if (timedOut) {
        content.querySelector("#quizClockValue").textContent = "00:00";
        content.querySelector("#quizClock").classList.add("late");
        content.querySelector("#quizCountdown").style.width = "0";
    }
    content.querySelectorAll(".quiz-option").forEach((el, i) => {
        el.disabled = true;
        if (i === q.correctIndex) {
            el.classList.add("correct");
            el.querySelector(".quiz-option-symbol").textContent = "✓";
        } else if (i === result.choice) {
            el.classList.add("wrong");
            el.querySelector(".quiz-option-symbol").textContent = "×";
        }
    });
    const title = timedOut ? "Время вышло · вопрос вернётся" : !right ? "Неверно · вопрос вернётся" :
        q.everWrong ? (q.done ? "Повторения пройдены" : "Верно · 1 из 2 повторений") : "Верно";
    const explanation = typeof q.explanation === "string" ? q.explanation.trim() : "";
    const feedback = content.querySelector("#quizFeedback");
    feedback.innerHTML = '<div class="quiz-feedback ' + (right ? "good" : "bad") + '"><h4>' + title + '</h4>' +
        '<p><strong>Правильный ответ:</strong> ' + escapeHtml(q.options[q.correctIndex]) + '</p>' +
        (explanation ? '<div class="quiz-explain">' + escapeHtml(explanation) + '</div>' : "") + '</div>';
    content.querySelector("#quizSidebar").innerHTML = quizProgress(state, appearance.qIdx);
    const next = content.querySelector("#quizNext");
    next.hidden = false;
    next.focus({preventScroll:true});
    if (matchMedia("(max-width:720px)").matches) {
        feedback.scrollIntoView({block:"nearest",behavior:"auto"});
    }
    renderMathInElement(feedback);
}

function renderQuizComplete() {
    const state = quizActive;
    if (!state || state.saved) return;
    state.saved = true;
    const content = document.getElementById("quizPageContent");
    const total = state.totalUnique;
    const pct = Math.round(state.correctFirstTry / total * 100);
    clearQuizMath(content);
    content.innerHTML = '<div class="quiz-run"><section class="quiz-panel quiz-result"><span class="quiz-eyebrow">Тренировка окончена</span>' +
        '<h3>Квиз пройден · ' + pct + '%</h3><p>С первого раза: <strong>' + state.correctFirstTry + ' из ' + total +
        '</strong>. Все вопросы с ошибками отработаны.</p><button type="button" class="btn quiz-next" id="quizDone">Готово</button></section></div>';
    content.querySelector("#quizDone").addEventListener("click", closeQuizPage);
    content.querySelector("#quizDone").focus({preventScroll:true});
    saveQuizResult(state);
}

document.addEventListener("keydown", event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.repeat || !/^[1-4]$/.test(event.key) ||
        event.target?.matches?.("input,textarea,select,[contenteditable]") ||
        !document.getElementById("quizPage")?.classList.contains("active")) return;
    const choice = document.querySelectorAll("#quizOptions .quiz-option")[Number(event.key) - 1];
    if (choice && !choice.disabled) { event.preventDefault(); choice.click(); }
});
