// Teardown for integration tests: drops only the one randomly named database a test run
// created on the isolated Xplore replica set. Anything else is refused.
import mongoose from "mongoose";

export const testReplicaSetUri = "mongodb://127.0.0.1:27018/?replicaSet=xplore-dev";
const temporaryName = /^xplore_auth_test_[a-f0-9]{10}$/;

export async function dropTemporaryDatabase(uri, dbName) {
  if (uri !== testReplicaSetUri || !temporaryName.test(dbName))
    throw new Error(`Refusing to drop non-temporary database ${dbName}`);
  const connection = await mongoose
    .createConnection(uri, { dbName, autoCreate: false, autoIndex: false })
    .asPromise();
  try {
    await connection.db.dropDatabase();
  } finally {
    await connection.destroy();
  }
}
