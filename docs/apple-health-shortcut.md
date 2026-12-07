# Build the "Emerson Rocha Health" Shortcut (one time, about 10 minutes)

Members use this Shortcut to send their Apple Health numbers to their profile every day (`api/health-sync.js`).
You build it once on your iPhone, share its iCloud link, and the site shows "Connect Apple Health" in every member's Health tab.

Before you start, run `supabase/health.sql` in the Supabase SQL editor; without it the sync has nowhere to save.

## 1. Create it

Open **Shortcuts**, tap **+**, and name it **Emerson Rocha Health**. Add these actions in this order (search for each name):

1. **Text**: type `PASTE-YOUR-SYNC-KEY`.
   Then **Set Variable**: name it `Key`.
2. **Find Health Samples**: Type **Steps**, add filter **Start Date is Today**.
   Then **Calculate Statistics**: **Sum** of Health Samples. Then **Set Variable** `Steps`.
3. **Find Health Samples**: Type **Active Energy**, **Start Date is Today**.
   Then **Calculate Statistics**: **Sum**. Then **Set Variable** `Energy`.
4. **Find Health Samples**: Type **Resting Heart Rate**, **Start Date is Today**.
   Then **Calculate Statistics**: **Average**. Then **Set Variable** `HR`.
5. **Find Health Samples**: Type **Sleep Analysis**, **Start Date is in the last 1 day**, and **Value is not In Bed** (add **Value is not Awake** too if it's offered).
   Then **Get Details of Health Sample**: **Duration**.
   Then **Calculate Statistics**: **Sum**. Then **Set Variable** `Sleep`.
6. **Current Date**, then **Format Date**: Date Format **Custom**, `yyyy-MM-dd`. Then **Set Variable** `Day`.
7. **Get Contents of URL**: `https://emersonrochaperformance.com/api/health-sync`
   * Method: **POST**
   * Headers: `Authorization` = `Bearer ` followed by the **Key** variable (there's a space after Bearer)
   * Request Body: **JSON**, with these fields:
     `date` = **Day**, `steps` = **Steps**, `active_kcal` = **Energy**, `resting_hr` = **HR**, `sleep_hours` = **Sleep**
8. **Show Notification**: `Health synced`.

Sleep can come out in hours, minutes or seconds depending on the iPhone; the site works out which.

## 2. Make it ask for the member's key

Tap the Shortcut's name at the top › **i** (Details) › **Setup** (or **Import Questions**) › **Add Question**.
Pick the **Text** action from step 1 and set the question to:
`Paste your sync key (Health tab in your Emerson Rocha Performance profile › Copy my sync key)`

## 3. Test it with your own key

Log in as a member (or ask a member to), open **Health** › **Copy my sync key**, paste it into the Text action, and run the Shortcut.
Tap **Allow** for Health and for the website. The notification should say "Health synced", and the day should appear in the member's Health tab with today's numbers.
Then put `PASTE-YOUR-SYNC-KEY` back in the Text action, so your key isn't shared.

## 4. Share it

Share › **Copy iCloud Link**. Send the link to Claude, or add it in Vercel as `HEALTH_SHORTCUT_URL` and redeploy.
Until that link is set, members don't see the Connect card, only the import and type-in options.

## What members do

1. Health tab › **Copy my sync key** › **Add the Shortcut**, and paste the key when asked.
2. Run it once and tap **Allow**.
3. Shortcuts › **Automation** › **+** › **Time of Day** (9 PM) › **Run Immediately** › **Emerson Rocha Health**.

The key only adds health numbers to that member's profile. It can't read anything, and it stops working if their membership lapses.
