import { mount } from '../index.ts';
import { stubAdapter } from './stub-adapter.ts';

mount(document.body, stubAdapter());
