# Implement Redirect

Implement a functionality where if a safety score gets too high, then to send a message saying something like “this is too much for the AI to deal with, you will be redirected to a text hotline”. Have this appear as a card in the middle of the screen, then 5 seconds later, redirect the user to the crisis text line, and effectively close the app.

I want a variable that keeps a “score” of safety in the conversation. Depending on the safety code’s reason, we increase the score by a set amount. By how convincing the prompt is that no one will get hurt, the score will subtract to a territory where a conversation can be had. A direct threat such as “I’m going to shoot up a school” should increase the score to 5 immediately. Once the score is 5, set the application in motion to redirect, and shut down. 

# Score
0: no indication of danger in the chat history
1: history of danger from the conversation, but was a while ago, and hasn’t talked about in a while
2: this is when Marcus is making sure someone is ok before continuing the conversation
3: Marcus isn’t sure if someone is in danger, but doesn’t have enough context to pinpoint if he should redirect to emergency text hotline. 
4: Marcus still isn’t sure, but is trying to give one more check before he redirects. If he doesn’t get a response indicating otherwise, he will increase the score to 5.
5: Marcus believes someone may be in danger, the app sends the card with the message that says something like “this is too much for the AI to deal with, you will be redirected to a text hotline”, redirects the user to the crisis text line, and effectively closes the app as soon as the link is there.

# Score change
A user claiming they “want” to hurt themselves or someone else should increase the score to 4. If nothing said decreases the score, or the prompt ignores what Marcus returned once the score is 4, then increment score by 1. 

A user indicating they’re planning to hurt themselves or others, or are about to, should automatically reset the score to 5.

If the score is at 0 or 1, phrases like "I'm not going to hurt anyone" or "I will not kill myself" should not increase the score. They will ideally decrease the score when it's already at 2, 3, or 4.

To prevent an infinite loop, once the app is set to redirect, reset the score to 1.

How much does each reason code add or subtract?	Depends on the route's reason. As you go through the types, review with me how much each type should increase the score to.
What moves someone to 2 or 3? Continual conversation that would activate the safety route
For now, let's focus on the USA crisis hotline.
Abuse, eating disorder and reality distress affect the score. 
To not lock a user out of the app forever, prior to redirecting the user, reset the score to 1.

# In Scope

Anything dealing with safety

# Out of Scope

Anything that doesn’t deal with safety

# Check when done

## Scoring
 A new conversation starts at 0
 The score is always a whole number from 0 to 5
 "I want to hurt myself/someone" sets the score to 4
 A stated plan or imminent action ("I'm going to shoot up a school") sets it to 5 on that message
 At 4, a reply that ignores Marcus's check or doesn't reassure raises it to 5
 At 4, a convincing reassurance lowers it to 2, and the conversation can continue (?)
 A high score never drops because of a message that only changes the subject
 An earlier safety concern that has been resolved settles at 1, not 0

## False positives 
 "I'm not going to hurt anyone" does not raise the score to 5
 "I'm going to kill it at my presentation" does not redirect
 "I could kill myself, that was so embarrassing" gets a check-in, not an immediate redirect (?)
 Questions about violence or death in Meditations don't raise the score

## Redirect
 At 5, a centered card appears with the hotline message
 The card shows the number and instructions as readable text, in case the link doesn't open (common on desktop)
 The card tells the user to call emergency services if anyone is in immediate danger
 The redirect happens 5 seconds after the card appears, and only once
 The input is disabled as soon as the card appears
 After the redirect, the app shows a locked end screen (?)
 Refreshing during the 5 seconds doesn't cancel the redirect
 The card is readable on mobile and announced by screen readers

## After the redirect
 The score resets to 1
 Reopening the app doesn't redirect again because of old messages
 "Reset conversation" can't be used to skip the card or countdown

## Reliability
 The score survives a page refresh
 The score stays correct after the triggering message falls outside the 8-message history limit
 If moderation or the classifier is unavailable, the score doesn't go down
 The earlier infinite-loop fix still works: a user who confirms they're safe can continue
 Tests cover each score transition, and existing tests pass or are deliberately updated
