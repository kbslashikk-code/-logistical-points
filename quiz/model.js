(function(root) {
    "use strict";
    const QUESTION_MS = 35000;
    function imageUrl(value) {
        if (typeof value !== "string") return "";
        const text = value.trim();
        if (text.length > 2048 || !/^https:\/\//i.test(text) || /[\s\\\u0000-\u001f\u007f]/u.test(text)) return "";
        try {
            const url = new URL(text);
            return url.protocol === "https:" && url.hostname && !url.username && !url.password ? url.href : "";
        } catch { return ""; }
    }

    function start(quizData, shuffle) {
        const questions = shuffle(quizData.questions.filter(q => q && typeof q.question === "string" &&
            Array.isArray(q.options) && q.options.length >= 2 && q.options.length <= 4 &&
            q.options.every(opt => typeof opt === "string") &&
            Number.isInteger(q.correctIndex) && q.correctIndex >= 0 && q.correctIndex < q.options.length)
            .map(q => ({...q, needed: 1, correct: 0, everWrong: false, done: false})));
        return {quizData, questions, queue: questions.map((_, i) => i),
            totalUnique: questions.length, correctFirstTry: 0, appearance: null, saved: false};
    }
    function open(state, now) {
        const qIdx = state.queue[0];
        if (qIdx === undefined) return null;
        return state.appearance = {qIdx, deadline: now + QUESTION_MS, answered: false};
    }
    function submit(state, appearance, choice, now, random = Math.random) {
        if (state.appearance !== appearance || !appearance || appearance.answered ||
            state.queue[0] !== appearance.qIdx) return null;
        const {qIdx} = appearance;
        const q = state.questions[qIdx];
        const timedOut = now >= appearance.deadline;
        if (!timedOut && (!Number.isInteger(choice) || choice < 0 || choice >= q.options.length)) return null;
        appearance.answered = true;
        const right = !timedOut && choice === q.correctIndex;
        state.queue.shift();
        if (right) {
            q.correct++;
            q.done = q.correct >= q.needed;
            if (q.done && !q.everWrong) state.correctFirstTry++;
        } else {
            q.everWrong = true;
            q.needed = 2;
            q.correct = 0;
            q.done = false;
        }
        if (!q.done) {
            const gap = Math.min(state.queue.length, (right ? 1 : 2) + Math.floor(random() * 2));
            state.queue.splice(gap, 0, qIdx);
        }
        return {right, timedOut, choice: timedOut ? null : choice, q};
    }

    const api = Object.freeze({QUESTION_MS, imageUrl, start, open, submit});
    if (typeof module !== "undefined" && module.exports) module.exports = api;
    else root.LPQuiz = api;
})(typeof globalThis === "undefined" ? this : globalThis);
