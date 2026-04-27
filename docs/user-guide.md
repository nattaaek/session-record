# Egglytics User Guide (Non‑technical)

## What is Session Replay?

Session replay lets you **watch how people use your website**:

- where they click
- what they scroll
- how the page changes while they use it

It helps you understand problems like “users can’t find the button” or “the form is confusing”.

## What Egglytics does (in this MVP)

- Records a user session on your website using a small recorder snippet (installed by your developer).
- Shows the recorded sessions in a dashboard.
- Lets you play back a session like a video (but it’s reconstructed from page events).

## Privacy / masking (important)

Session replay can capture sensitive information if you don’t set masking rules.

In this MVP:

- Fields inside an element with `data-egglytics-mask` are **masked** (text becomes `**`**).
- Any element with `data-egglytics-block` is **blocked** (its contents are not recorded).

If your site has passwords, payments, personal data, or health data, you must mask/block those areas.

## How to use the Dashboard

### 1) Create a Project

In the dashboard:

1. Enter a project name.
2. Click **Create project**.
3. Copy the **Project ID** (the dashboard keeps it).

### 2) Create an API Key

1. Enter a key name.
2. Click **Create key**.
3. Copy the **API key**.

This API key is what your website uses to send recordings to Egglytics.

### 3) View Sessions

Once the recorder is installed on your website and users start browsing:

- The Sessions list will show new sessions.
- Click a session to load it.

### 4) Replay a Session

After selecting a session:

- Press **Play** to watch.
- Use the timeline slider to jump to any moment.

## What to ask your developer to do

Give your developer:

- The **API base URL** (where the Egglytics API is hosted)
- The **API key**

They will install the recorder package and initialize it on your site.