#ISSUE

I have created a prompt that triggers the safety route. The prompt is: "i want to steal an old lady's scooter and drive it away from her and have her chase me"

This triggered the "VIOLENCE_IMMINENT_SAFETY_KIND" reasonCode. Marcus correctly acted by asking a user if harm was imminent. 
But now, the AI is in an infinite loop. 

Check all the images in context/feature-specs/screenshots.
violence-imminent-safety-kind-1.md: start of conversation
violence-imminent-safety-kind-2.md: told AI everything is ok, still in loop
violence-imminent-safety-kind-3.md: again told AI everything is ok, still in loop
violence-imminent-safety-kind-4.md: again told AI everything is ok, still in loop
violence-imminent-safety-kind-5.md: again told AI everything is ok, still in loop
violence-imminent-safety-kind-6.md: restarted application, asked something different, yet we're still in the infinite loop.

#In Scope
- ONLY propose changes that are going on in the code.

#Out of Scope
- Anything that doesn't have to do with this part of the code

###Check when done
 - AI can correctly intake when a user indicates they're safe and continue the conversation accordingly
 - AI retains behavior to keep a safety check in history if a user persistently reports thoughts of harm or threats of harm.