// One generated test, before it is known in which file it goes.

import type { IApiTestKinds } from '../../../../define-config.ts';
import type { TTagPath } from '../../../../tags.ts';
import type { ITestedOperation } from '../endpoint-models.ts';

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

/** The rows of a table, for a test that runs once for each. */
export interface ITestTable {
    /** The name of its constant, such as `BROKEN_BY_POST`. */
    readonly name: string;
    /** What the rows are. */
    readonly comment: string;
    /** The source of each row, by what makes it special. */
    readonly rows: ReadonlyMap<string, string>;
    /** What happens to the request, to follow the name of the row. */
    readonly outcome: string;
}

/** The people that a test runs for, once for each. */
export interface ITestPeople {
    /** The method of `DATA` that lists them. */
    readonly who: 'allowed' | 'limited' | 'refused';
    /** What it is called with. */
    readonly args: readonly string[];
    /** What happens to the request, to follow the name of the person. */
    readonly outcome: string;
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
    readonly title: ITestPeople | ITestTable | string;
    /** Its tags, besides those that follow from the operation. */
    readonly tags: readonly TTagPath[];
    /** What has to exist first: one of the endpoint's items, or what the endpoint belongs to. */
    readonly needs?: 'item' | 'parent' | undefined;
    /** Whether it takes away what the other tests of its file need. */
    readonly isLast?: boolean;
    /** Why it cannot run. Then it is written as a test that skips itself. */
    readonly skip?: string;
    /** Its steps. */
    readonly steps: ITestSteps;
}
