/// <reference types="vite/client" />
import { mount } from 'svelte';
import App from './App.svelte';

mount(App, { target: document.getElementById('appstudio')! });
