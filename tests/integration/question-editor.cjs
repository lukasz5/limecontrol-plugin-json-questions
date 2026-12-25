// SPDX-License-Identifier: GPL-2.0-or-later
// LimeSurvey's own question editor opens and saves type U questions while the plugin is active (HTTP 500 before 0.1.1).
'use strict';
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { login } = require('./admin.cjs');

async function main() {
    const [base, ...questions] = process.argv.slice(2);
    if (!['127.0.0.1', 'localhost'].includes(new URL(base).hostname) || !questions.length || questions.some(q => !/^\d+$/.test(q))) {
        throw new Error('Questions of an isolated loopback installation are required');
    }
    const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
    const page = await browser.newPage({locale:'en-US'});
    try {
        await login(page, base);
        for (const question of questions) {
            const url = base + '/index.php/questionAdministration/edit/questionId/' + question;
            assert.equal((await page.goto(url)).status(), 200, 'question editor ' + question);
            await page.locator('#edit-question-form').waitFor({ state: 'attached' });
            assert.equal(await page.locator('[name*="lcjq_"]').count(), 0, 'plugin data must not be part of the question form');
            // The page opens on the question summary; the form is behind the Edit button.
            await page.locator('[onclick*="questionEditor.showEditor"]').first().click();
            await page.locator('#save-button-create-question').waitFor();
            assert.equal(await page.getByText(/^lcjq_/).filter({ visible: true }).count(), 0, 'no empty setting is shown');
            const [saved] = await Promise.all([
                page.waitForResponse(answer => /saveQuestionData/.test(answer.url()) && answer.request().method() === 'POST'),
                page.locator('#save-button-create-question').click(),
            ]);
            assert.ok(saved.status() < 400, 'saving question ' + question + ': ' + saved.status());
            await page.waitForLoadState();
            assert.equal((await page.goto(url)).status(), 200, 'question editor after saving ' + question);
        }
        console.log('LimeSurvey question editor opened and saved ' + questions.length + ' question(s).');
    } finally {
        await browser.close();
    }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
