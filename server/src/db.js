// MySQL connection pool. Every route borrows a connection from this pool
// instead of opening a new one per request (fast + safe).
const mysql = require('mysql2/promise');
const config = require('./config');

const pool = mysql.createPool({
  host: config.db.host,
  port: config.db.port,
  user: config.db.user,
  password: config.db.password,
  database: config.db.database,
  waitForConnections: true,
  connectionLimit: 10,
  decimalNumbers: true,     // DECIMAL columns come back as JS numbers
  dateStrings: true,        // DATETIME comes back as "YYYY-MM-DD HH:mm:ss"
  namedPlaceholders: false,
});

module.exports = pool;
