import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';
import { kvs, Filter, FilterConditions } from '@forge/kvs';
import createReleaseResolver from './release';

const resolver = new Resolver();
resolver.define(
  'release',
  createReleaseResolver({ api, route, kvs, Filter, FilterConditions }),
);
export const handler = resolver.getDefinitions();
