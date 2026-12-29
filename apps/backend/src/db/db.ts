import { drizzle } from 'drizzle-orm/postgres-js'; //ORM/Query builder; converts (db.select().from(products).where(...)) into a plain text SQL command string ("SELECT ... FROM \"products\" WHERE ...") because PostgreSQL only understands the SQL language (SELECT * FROM products WHERE stock_kg > 0;), and then handing that SQL string to the postgres driver (queryClient) to send over the network to Neon!
import postgres from 'postgres'; // datbase driver for PostgreSQL like node-redis is for redis
import * as schema from './schema.ts';

const connectionString =
    process.env.NODE_ENV === 'test' ? process.env.TEST_DATABASE_URL : process.env.DATABASE_URL;

if (!connectionString) {
    throw new Error(
        process.env.NODE_ENV === 'test'
            ? '❌ TEST_DATABASE_URL is missing!'
            : '❌ DATABASE_URL is missing!'
    );
}

export const queryClient = postgres(connectionString, { max: 10 }); //lazy connection when query is made, max 10 connections in the pool (Neon free tier limit); therefore, no connect command or disconnect command is needed. The connection is automatically managed by the postgres driver. Errors handled in try/catch blocks in the route handlers when queries execute. If the connection is lost, the driver will automatically attempt to reconnect on the next query.

const db = drizzle(queryClient, {
    schema,
    logger: process.env.NODE_ENV === 'development',
});

export default db;
