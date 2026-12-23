import assert from 'node:assert/strict'
import {
  buildCombinedExamBlock,
  correctIndicesOf,
  extractPortalMcqs,
  filterMcqQuestions,
  hasOdiaContent,
} from '../src/lib/mcqBank.js'

const sampleContent = {
  units: [
    {
      id: 'u1',
      title: 'Unit 1: Basics',
      color: '#0a84ff',
      chapters: [
        {
          id: 'c1',
          title: 'Intro to PE',
          blocks: [
            { id: 'b_text', type: 'heading-paragraph', data: { heading: 'Notes' } },
            {
              id: 'b_mcq1',
              type: 'mcq',
              data: {
                title: 'Set A',
                settings: { timeLimitOn: true, timeLimit: 10 },
                questions: [
                  {
                    id: '1',
                    question: 'What is PE?',
                    odiaQuestion: 'ଶାରୀରିକ ଶିକ୍ଷା କଣ?',
                    options: ['Exercise', 'All-round development', 'Games', 'None'],
                    odiaOptions: ['ବ୍ୟାୟାମ', 'ସର୍ବାଙ୍ଗୀନ ବିକାଶ', 'ଖେଳ', 'କିଛି ନୁହେଁ'],
                    answer: 1,
                    explanation: 'All-round development.',
                    odiaExplanation: 'ସର୍ବାଙ୍ଗୀନ ବିକାଶ।',
                    difficulty: 'Easy',
                    subject: 'Concept',
                  },
                  {
                    id: '2',
                    type: 'multiple',
                    question: 'Select fitness parts',
                    options: ['Speed', 'Strength', 'IQ', 'Flexibility'],
                    answers: [0, 1, 3],
                    explanation: 'Speed, strength, flexibility.',
                    difficulty: 'Hard',
                  },
                ],
              },
            },
          ],
        },
        {
          id: 'c2',
          title: 'No MCQ Chapter',
          blocks: [{ id: 'b_only_text', type: 'heading-paragraph', data: {} }],
        },
      ],
    },
    {
      id: 'u2',
      title: 'Unit 2: Empty',
      chapters: [],
    },
  ],
}

const bank = extractPortalMcqs(sampleContent, { b_mcq1: { score: 2, total: 2, percent: 100 } }, { b_mcq1: 1 })
assert.equal(bank.totalUnits, 1)
assert.equal(bank.totalChapters, 1)
assert.equal(bank.totalBlocks, 1)
assert.equal(bank.totalQuestions, 2)
assert.equal(bank.units[0].chapters[0].blocks[0].lastScore.percent, 100)
assert.equal(bank.units[0].chapters[0].blocks[0].attemptsUsed, 1)

assert.equal(hasOdiaContent(bank.allQuestions), true)
assert.equal(filterMcqQuestions(bank.allQuestions, { query: 'ଶାରୀରିକ' }).length, 1)
assert.equal(filterMcqQuestions(bank.allQuestions, { difficulty: 'Hard' }).length, 1)
assert.equal(filterMcqQuestions(bank.allQuestions, { blockId: 'b_mcq1' }).length, 2)
assert.equal(filterMcqQuestions(bank.allQuestions, { blockId: 'other' }).length, 0)

assert.deepEqual(correctIndicesOf(bank.allQuestions[0]), [1])
assert.deepEqual(correctIndicesOf(bank.allQuestions[1]), [0, 1, 3])

const combined = buildCombinedExamBlock({
  id: 'comb_1',
  title: 'Combined Test',
  questions: bank.allQuestions,
  settings: { negativeMarking: true, randomizeQuestions: true },
})
assert.equal(combined.type, 'mcq')
assert.equal(combined.data.questions.length, 2)
assert.equal(combined.data.settings.negativeMarking, true)
assert.equal(combined.data.settings.randomizeQuestions, true)
assert.equal(combined.data.questions[0].id, 'b_mcq1::1')

console.log('ALL mcqBank tests PASSED!')
