'use strict';

const { MongoClient } = require('mongodb');
const crypto = require('crypto');

class MongoStorage {
  constructor(uri) {
    this.client = new MongoClient(uri);
    this.databaseName = new URL(uri).pathname.slice(1).split('?')[0];
    this.pendingWrite = Promise.resolve();
  }

  async connect() {
    await this.client.connect();
    this.database = this.client.db(this.databaseName);
    await this.database.command({ ping: 1 });
  }

  async load() {
    const [settings, students, questions, sessions] = await Promise.all([
      this.database.collection('app_settings').findOne({ _id: 'main' }),
      this.database.collection('students').find().toArray(),
      this.database.collection('questions').find().toArray(),
      this.database.collection('sessions').find().toArray()
    ]);
    if (!settings) return null;

    return {
      students: students.map(({ _id, ...student }) => student),
      questions: questions.map(({ _id, ...question }) => question),
      sessions: Object.fromEntries(sessions.map(({ _id, ...session }) => [_id, session])),
      seq: settings.seq,
      settings: settings.settings
    };
  }

  async acquireRequestLock() {
    const locks = this.database.collection('request_locks');
    try {
      await locks.updateOne(
        { _id: 'main' },
        { $setOnInsert: { owner: null, leaseUntil: new Date(0) } },
        { upsert: true }
      );
    } catch (error) {
      if (error.code !== 11000) throw error;
    }

    const owner = crypto.randomBytes(16).toString('hex');
    const deadline = Date.now() + 7000;
    while (Date.now() < deadline) {
      const acquired = await locks.updateOne(
        { _id: 'main', leaseUntil: { $lte: new Date() } },
        { $set: { owner, leaseUntil: new Date(Date.now() + 30000) } }
      );
      if (acquired.modifiedCount === 1) {
        return async () => {
          const released = await locks.updateOne(
            { _id: 'main', owner },
            { $set: { owner: null, leaseUntil: new Date(0) } }
          );
          if (released.matchedCount !== 1) throw new Error('MongoDB request lock could not be released.');
        };
      }
      await new Promise(resolve => setTimeout(resolve, 75));
    }

    const error = new Error('Another request is still being processed. Please retry.');
    error.status = 503;
    throw error;
  }

  save(state) {
    const snapshot = structuredClone(state);
    const write = this.pendingWrite.catch(() => {}).then(() => this.write(snapshot));
    this.pendingWrite = write;
    return write;
  }

  async write(state) {
    const students = this.database.collection('students');
    const questions = this.database.collection('questions');
    const sessions = this.database.collection('sessions');
    const session = this.client.startSession();
    try {
      await session.withTransaction(async () => {
        await this.replaceAll(students, state.students, student => student.id, record => record, session);
        await this.replaceAll(questions, state.questions, question => question.id, record => record, session);
        await this.replaceAll(sessions, Object.entries(state.sessions), ([key]) => key, ([, value]) => value, session);
        await this.database.collection('app_settings').replaceOne(
          { _id: 'main' },
          { _id: 'main', seq: state.seq, settings: state.settings },
          { upsert: true, session }
        );
      });
    } finally {
      await session.endSession();
    }
  }

  async replaceAll(collection, records, getId, getDocument = record => record, session) {
    const operations = records.map(record => {
      const id = getId(record);
      return {
        replaceOne: {
          filter: { _id: id },
          replacement: { _id: id, ...getDocument(record) },
          upsert: true
        }
      };
    });
    if (operations.length) await collection.bulkWrite(operations, { ordered: true, session });

    const ids = records.map(getId);
    await collection.deleteMany(ids.length ? { _id: { $nin: ids } } : {}, { session });
  }

  async close() {
    await this.pendingWrite.catch(() => {});
    await this.client.close();
  }
}

module.exports = MongoStorage;
