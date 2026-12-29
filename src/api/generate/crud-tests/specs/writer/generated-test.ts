// One generated test, before it is known in which file it goes.

import type { IApiTestKinds } from '../../../../../define-config.ts';
import type { TTagPath } from '../../../../../tags.ts';
import type { ITestedOperation } from '../../endpoint-models.ts';

/** The tag of each method: what it does with a record. */
export const METHOD_TAGS: Readonly<Record<string, TTagPath>> = {
    POST: 'crud.create',
    GET: 'crud.read',
    PUT: 'crud.update',
    PATCH: 'crud.update',
    DELETE: 'crud.delete',
};

/** What a test checks: whether a method works, what it refuses, or who may call it. */
export type TTestKind = 'access' | 'crud' | 'permissions' | 'validation';

/** The steps of one test. */
interface ITestSteps {
    /** What must be there before the request: one statement on each line. */
    readonly arrange?: readonly string[];
    /** The request. */
    readonly act: readonly string[];
    /** What must be true afterwards. */
    readonly assert: readonly string[];
}

/** What the rows of a table are. The name of its constant starts with this. */
export type TTableKind = 'ACCEPTED' | 'BROKEN' | 'MISSING';

/** Changes to the body of one method. A file writes tables with the same rows only once. */
export interface ITestTable {
    /** What the rows are. */
    readonly kind: TTableKind;
    /** The method, such as `POST`. */
    readonly method: string;
    /** The source of each row, by what makes it special. */
    readonly rows: ReadonlyMap<string, string>;
}

/** What a test runs through, once for each. */
interface ITestLoop {
    /** What happens to the request, to follow the name of the row or person. */
    readonly outcome: string;
}

/** A test that runs once for each row of its tables. */
export interface ITestRows extends ITestLoop {
    /** The variable with the rows, in a loop where `PUT` and `PATCH` have different ones. */
    readonly variable: 'accepted' | 'broken';
    /** The tables. */
    readonly tables: readonly ITestTable[];
}

/** A test that runs once for each person. */
export interface ITestPeople extends ITestLoop {
    /** The method of `DATA` that lists them. */
    readonly who: 'allowed' | 'limited' | 'refused';
    /** What it is called with, as source text. */
    readonly args: readonly string[];
}

/** One generated test. */
export interface IGeneratedTest {
    /** What it checks. */
    readonly kind: TTestKind;
    /** The setting that leaves it out. A test without one is always written. */
    readonly setting?: keyof IApiTestKinds;
    /** The operation that it calls. */
    readonly operation: ITestedOperation;
    /** What it says after the route, or what it runs through. */
    readonly title: ITestPeople | ITestRows | string;
    /** Its tags, besides those that follow from the operation. */
    readonly tags: readonly TTagPath[];
    /** What has to exist first: one of the endpoint's items, or what the endpoint belongs to. */
    readonly needs?: 'item' | 'parent' | undefined;
    /** Whether it takes away what the other tests of its file need. */
    readonly isLast?: boolean;
    /** Why it cannot run. Then it is written as a test that skips itself. */
    readonly skip?: string;
    /** The same test of `PATCH`, when this one is of `PUT` and one loop runs both. */
    readonly twin?: IGeneratedTest;
    /** Its steps. */
    readonly steps: ITestSteps;
}
