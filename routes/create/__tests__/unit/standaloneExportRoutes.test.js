import { afterEach, expect, jest, test } from '@jest/globals';
import AdmZip from 'adm-zip';
import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import request from 'supertest';
import Quiz from '../../models/Quiz.js';
import exportController from '../../controllers/exportController.js';

const quizId = '1'.repeat(24);
const ownerId = '2'.repeat(24);
const activities = ['Alpha', 'Beta'].map((label, index) => ({
  _id: String(index + 3).repeat(24),
  type: 'sort-paragraphs',
  questionText: `Sort the ${label} steps.`,
  content: { paragraphs: [`${label} first`, `${label} second`] }
}));
const files = [];

afterEach(async () => {
  jest.restoreAllMocks();
  await Promise.all(files.splice(0).map(file => fs.rm(file, { force: true })));
});

test('exports selected Standalone activities as independent packages from the owned quiz', async () => {
  const source = { _id: quizId, createdBy: ownerId, name: 'Practice', settings: { targetFormat: 'standalone' },
    learningObjectives: [], questions: activities };
  const quiz = { ...source, addExport: jest.fn(), toObject: () => ({ ...source }) };
  const findOne = jest.spyOn(Quiz, 'findOne').mockImplementation(() => ({
    populate: () => ({ populate: async () => quiz })
  }));
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    req.user = { id: ownerId };
    req.isAuthenticated = () => true;
    next();
  });
  app.use('/api/export', exportController);

  const endpoint = `/api/export/h5p/${quizId}`;
  await request(app).post(endpoint).expect(400);
  await request(app).post(endpoint).send({ questionId: '9'.repeat(24) }).expect(404);
  expect(quiz.addExport).not.toHaveBeenCalled();

  const filenames = [];
  for (const [index, activity] of activities.entries()) {
    const response = await request(app).post(endpoint).send({ questionId: activity._id }).expect(201);
    const { filename, metadata } = response.body.data;
    const file = path.join('routes/create/uploads', filename);
    files.push(file);
    filenames.push(filename);
    const archive = new AdmZip(await fs.readFile(file));
    expect(JSON.parse(archive.readAsText('h5p.json')).mainLibrary).toBe('H5P.SortParagraphs');
    const content = archive.readAsText('content/content.json');
    expect(content).toContain(activity.content.paragraphs[0]);
    expect(content).not.toContain(activities[1 - index].content.paragraphs[0]);
    expect(metadata.questionCount).toBe(1);
  }
  expect(new Set(filenames).size).toBe(2);
  expect(quiz.addExport).toHaveBeenCalledTimes(2);
  expect(findOne).toHaveBeenCalledWith({ _id: quizId, createdBy: ownerId });
});
