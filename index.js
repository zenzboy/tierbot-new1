require('dotenv').config();

const {
  Client,
  GatewayIntentBits,
  Events,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  SlashCommandBuilder,
  ChannelType,
  PermissionsBitField
} = require('discord.js');

const config = require('./config.js');

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers]
});

const modes = ['nethpot', 'sword', 'crystal', 'smp', 'axe', 'mace'];

const profiles = {};
const queues = {};
const openQueues = {};
const queueMessages = {};
const queueTesters = {};
const lastClosed = {};

for (const mode of modes) {
  queues[mode] = [];
  openQueues[mode] = false;
}

const commands = [
  new SlashCommandBuilder()
    .setName('queue')
    .setDescription('Queue controls')
    .addSubcommand(sub =>
      sub.setName('start')
        .setDescription('Start queue')
        .addStringOption(o =>
          o.setName('gamemode')
            .setDescription('Gamemode')
            .setRequired(true)
            .addChoices(...modes.map(m => ({ name: m, value: m })))
        )
    )
    .addSubcommand(sub =>
      sub.setName('close')
        .setDescription('Close queue')
        .addStringOption(o =>
          o.setName('gamemode')
            .setDescription('Gamemode')
            .setRequired(true)
            .addChoices(...modes.map(m => ({ name: m, value: m })))
        )
    ),

  new SlashCommandBuilder()
    .setName('drag')
    .setDescription('Create ticket for first queue player')
    .addStringOption(o =>
      o.setName('gamemode')
        .setDescription('Gamemode')
        .setRequired(true)
        .addChoices(...modes.map(m => ({ name: m, value: m })))
    )
];

client.once(Events.ClientReady, async () => {
  console.log(`${client.user.tag} online`);

  const guild = client.guilds.cache.first();
  await guild.commands.set(commands.map(c => c.toJSON()));
  console.log('Slash commands loaded.');

  const requestChannel = await client.channels.fetch(config.requestChannel);

  const oldMessages = await requestChannel.messages.fetch({ limit: 20 });
  const oldPanel = oldMessages.find(
    m => m.author.id === client.user.id &&
    m.embeds[0]?.title?.includes('BoltPvP Tier Testing')
  );

  if (!oldPanel) {
    const requestEmbed = new EmbedBuilder()
      .setTitle('⚡ BoltPvP Tier Testing')
      .setDescription(
`Welcome to the official **BoltPvP Tier Testing** system.

📌 **How It Works**
• Select your gamemode below
• Fill your testing profile
• Receive the waitlist role
• Wait for a tester to open queue
• Join the live queue when pinged

🎮 **Gamemodes**
⚔️ Sword
🪓 Axe
🧪 Nethpot
💎 Crystal
🌍 SMP
🔨 Mace

📋 **Rules**
• Use your real IGN
• Stay active while queued
• Respect staff/testers
• No fake applications`
      )
      .setColor('#ffaa00');

    const row1 = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('profile_nethpot').setLabel('Nethpot').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('profile_sword').setLabel('Sword').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('profile_crystal').setLabel('Crystal').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('profile_smp').setLabel('SMP').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('profile_axe').setLabel('Axe').setStyle(ButtonStyle.Primary)
    );

    const row2 = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('profile_mace').setLabel('Mace').setStyle(ButtonStyle.Primary)
    );

    await requestChannel.send({
      embeds: [requestEmbed],
      components: [row1, row2]
    });
  }
});

function queueEmbed(mode, closed = false) {
  if (closed) {
    return new EmbedBuilder()
      .setTitle(`🔒 ${mode.toUpperCase()} Testing Closed`)
      .setDescription(`Testing is currently **OFF**.\n\n🕒 Last testing: ${lastClosed[mode] || 'Unknown'}`)
      .setColor('#ff4444');
  }

  const players = queues[mode].length
    ? queues[mode].map((p, i) => `${i + 1}. <@${p.user}>`).join('\n')
    : 'No players in queue yet.';

  return new EmbedBuilder()
    .setTitle(`⚡ ${mode.toUpperCase()} Live Queue`)
    .setDescription(`👨‍⚖️ **Tester Available:** <@${queueTesters[mode]}>\n\n${players}`)
    .setColor('#ffaa00')
    .setFooter({ text: `BoltPvP • ${queues[mode].length}/20 Players` });
}

function joinButton(mode, disabled = false) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`join_${mode}`)
      .setLabel(disabled ? 'Testing Closed' : 'Join Queue')
      .setStyle(disabled ? ButtonStyle.Secondary : ButtonStyle.Success)
      .setDisabled(disabled)
  );
}

client.on(Events.InteractionCreate, async interaction => {
  try {
    if (interaction.isChatInputCommand()) {
      if (!interaction.member.roles.cache.has(config.testerRole)) {
        return interaction.reply({ content: '❌ Tester only command.', ephemeral: true });
      }

      if (interaction.commandName === 'queue') {
        const sub = interaction.options.getSubcommand();
        const mode = interaction.options.getString('gamemode');

        if (sub === 'start') {
          openQueues[mode] = true;
          queues[mode] = [];
          queueTesters[mode] = interaction.user.id;

          const channel = await client.channels.fetch(config.queueChannels[mode]);

          const msg = await channel.send({
            content: `<@&${config.queueRoles[mode]}> ${mode.toUpperCase()} testing is now **OPEN**.`,
            embeds: [queueEmbed(mode)],
            components: [joinButton(mode)]
          });

          queueMessages[mode] = msg;

          return interaction.reply({ content: `✅ ${mode} queue started.`, ephemeral: true });
        }

        if (sub === 'close') {
          openQueues[mode] = false;
          lastClosed[mode] = `<t:${Math.floor(Date.now() / 1000)}:R>`;

          if (queueMessages[mode]) {
            await queueMessages[mode].edit({
              content: `${mode.toUpperCase()} testing is now **CLOSED**.`,
              embeds: [queueEmbed(mode, true)],
              components: [joinButton(mode, true)]
            });
          }

          return interaction.reply({ content: `✅ ${mode} queue closed.`, ephemeral: true });
        }
      }

      if (interaction.commandName === 'drag') {
        const mode = interaction.options.getString('gamemode');

        if (!queues[mode].length) {
          return interaction.reply({ content: '❌ Queue is empty.', ephemeral: true });
        }

        const player = queues[mode].shift();

        if (queueMessages[mode]) {
          await queueMessages[mode].edit({ embeds: [queueEmbed(mode)] });
        }

        const safeIgn = player.ign.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20) || 'player';

        const ticket = await interaction.guild.channels.create({
          name: `${mode}-${safeIgn}`,
          type: ChannelType.GuildText,
          parent: config.ticketCategory,
          permissionOverwrites: [
            { id: interaction.guild.id, deny: [PermissionsBitField.Flags.ViewChannel] },
            { id: player.user, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory] },
            { id: config.staffRole, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory] },
            { id: interaction.user.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory] }
          ]
        });

        const ticketEmbed = new EmbedBuilder()
          .setTitle('⚡ BoltPvP Test Ticket')
          .setDescription(
`👤 **Player:** <@${player.user}>
🎮 **IGN:** ${player.ign}
🏆 **Previous Tier:** ${player.tier}
🌍 **Preferred Server:** ${player.server}
⚔️ **Gamemode:** ${mode}
👨‍⚖️ **Tester:** <@${interaction.user.id}>`
          )
          .setColor('#00ff88');

        const closeRow = new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId('close_ticket').setLabel('Close Ticket').setStyle(ButtonStyle.Danger)
        );

        await ticket.send({
          content: `<@${player.user}> <@${interaction.user.id}>`,
          embeds: [ticketEmbed],
          components: [closeRow]
        });

        return interaction.reply({ content: `✅ Ticket created for ${player.ign}.`, ephemeral: true });
      }
    }

    if (interaction.isButton()) {
      const id = interaction.customId;

      if (id === 'close_ticket') {
        if (!interaction.member.roles.cache.has(config.testerRole) && !interaction.member.roles.cache.has(config.staffRole)) {
          return interaction.reply({ content: '❌ Only testers/staff can close tickets.', ephemeral: true });
        }

        const confirmRow = new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId('confirm_close').setLabel('Yes Close Ticket').setStyle(ButtonStyle.Danger),
          new ButtonBuilder().setCustomId('cancel_close').setLabel('Cancel').setStyle(ButtonStyle.Secondary)
        );

        return interaction.reply({
          content: '⚠️ Are you sure you want to close this ticket?',
          components: [confirmRow],
          ephemeral: true
        });
      }

      if (id === 'confirm_close') {
        await interaction.reply({ content: '🔒 Closing ticket in 5 seconds...' });
        setTimeout(() => interaction.channel.delete().catch(() => {}), 5000);
        return;
      }

      if (id === 'cancel_close') {
        return interaction.reply({ content: '❌ Ticket close cancelled.', ephemeral: true });
      }

      if (id.startsWith('profile_')) {
        const mode = id.replace('profile_', '');

        const modal = new ModalBuilder()
          .setCustomId(`profileform_${mode}`)
          .setTitle(`${mode} Test Profile`);

        modal.addComponents(
          new ActionRowBuilder().addComponents(
            new TextInputBuilder().setCustomId('ign').setLabel('Minecraft IGN').setPlaceholder('Example: BoltOwner').setStyle(TextInputStyle.Short).setRequired(true)
          ),
          new ActionRowBuilder().addComponents(
            new TextInputBuilder().setCustomId('tier').setLabel('Previous Tier').setPlaceholder('Example: LT3').setStyle(TextInputStyle.Short).setRequired(true)
          ),
          new ActionRowBuilder().addComponents(
            new TextInputBuilder().setCustomId('server').setLabel('Preferred Server').setPlaceholder('Example: boltpvp.fun').setStyle(TextInputStyle.Short).setRequired(true)
          )
        );

        return interaction.showModal(modal);
      }

      if (id.startsWith('join_')) {
        const mode = id.replace('join_', '');

        if (!openQueues[mode]) {
          return interaction.reply({ content: '❌ Testing is not open.', ephemeral: true });
        }

        if (!profiles[interaction.user.id]?.[mode]) {
          return interaction.reply({ content: '❌ Fill the form in #request-test first.', ephemeral: true });
        }

        if (queues[mode].length >= 20) {
          return interaction.reply({ content: '❌ Queue is full.', ephemeral: true });
        }

        if (queues[mode].some(p => p.user === interaction.user.id)) {
          return interaction.reply({ content: '❌ You are already in queue.', ephemeral: true });
        }

        queues[mode].push({
          user: interaction.user.id,
          ...profiles[interaction.user.id][mode]
        });

        if (queueMessages[mode]) {
          await queueMessages[mode].edit({ embeds: [queueEmbed(mode)] });
        }

        return interaction.reply({ content: `✅ Joined ${mode} queue.`, ephemeral: true });
      }
    }

    if (interaction.isModalSubmit()) {
      await interaction.deferReply({ ephemeral: true });

      const mode = interaction.customId.replace('profileform_', '');

      if (!profiles[interaction.user.id]) profiles[interaction.user.id] = {};

      profiles[interaction.user.id][mode] = {
        ign: interaction.fields.getTextInputValue('ign'),
        tier: interaction.fields.getTextInputValue('tier'),
        server: interaction.fields.getTextInputValue('server')
      };

      const member = await interaction.guild.members.fetch(interaction.user.id);
      await member.roles.add(config.queueRoles[mode]);

      return interaction.editReply({
        content: `✅ Profile saved for ${mode}. You received the waitlist role.`
      });
    }
  } catch (err) {
    console.error(err);

    if (!interaction.replied && !interaction.deferred) {
      await interaction.reply({
        content: '❌ Something went wrong. Check console.',
        ephemeral: true
      }).catch(() => {});
    }
  }
});

client.login(process.env.TOKEN);